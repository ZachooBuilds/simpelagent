"""
RAG Document Processing Microservice
=====================================
POST /process   — parse a document (file upload or URL), return chunks + images
POST /process-and-ingest — parse + auto-ingest into Convex RAG backend
GET  /health    — liveness + Fireworks vision connectivity check

Auth: set API_KEY env var to require a Bearer token from callers.
      Leave unset (or empty) for no auth (dev/internal use).
"""

import logging
import os
import tempfile
from pathlib import Path
from typing import Optional

import httpx
from fastapi import Depends, FastAPI, File, Form, HTTPException, Security, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.models import ProcessResponse
from app.parser import process_document
from app.vision import check_vision_health

# ── Logging ──────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
)
logger = logging.getLogger(__name__)

# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="RAG Document Processing API",
    description="Converts documents to RAG-ready chunks + image captions via Fireworks vision.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# ── Optional Bearer-token auth ────────────────────────────────────────────────
API_KEY = os.getenv("API_KEY", "")  # empty = no auth required
_bearer = HTTPBearer(auto_error=False)


async def verify_api_key(
    credentials: Optional[HTTPAuthorizationCredentials] = Security(_bearer),
) -> None:
    if not API_KEY:
        return  # auth disabled
    if not credentials or credentials.credentials != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


# ── Convex integration ────────────────────────────────────────────────────────
CONVEX_SITE_URL = os.getenv("CONVEX_SITE_URL", "")


async def _report_progress(convex_document_id: str, stage: str, percent: int) -> None:
    """Send a progress update to Convex."""
    if not CONVEX_SITE_URL or not convex_document_id:
        return
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.post(
                f"{CONVEX_SITE_URL}/update-document-progress",
                json={
                    "documentId": convex_document_id,
                    "stage": stage,
                    "percent": percent,
                },
            )
    except Exception as e:  # noqa: BLE001
        logger.warning("Progress update failed: %s", e)


async def _ingest_to_convex(
    result: ProcessResponse,
    namespace: str,
    title: str,
    convex_document_id: str = "",
) -> dict:
    """Send processed chunks + images to the Convex /ingest-document endpoint."""
    if not CONVEX_SITE_URL:
        return {"status": "skipped", "reason": "CONVEX_SITE_URL not set"}

    payload = {
        "documentId": result.document_id,
        "filename": result.filename,
        "title": title or result.filename,
        "namespace": namespace,
        "chunks": [c.model_dump() for c in result.chunks],
        "images": [img.model_dump() for img in result.images],
        "stats": result.stats.model_dump(),
    }
    if convex_document_id:
        payload["convexDocumentId"] = convex_document_id

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(
                f"{CONVEX_SITE_URL}/ingest-document",
                json=payload,
            )
            resp.raise_for_status()
            return resp.json()
    except Exception as e:  # noqa: BLE001
        logger.error("Failed to ingest to Convex: %s", e)
        return {"status": "error", "error": str(e)}


# ── Routes ────────────────────────────────────────────────────────────────────

@app.get("/health", tags=["ops"])
async def health() -> dict:
    """Liveness probe + Fireworks vision connectivity check."""
    vision = await check_vision_health()
    return {
        "status": "ok",
        "vision": vision,
    }


async def _process_source(
    file: Optional[UploadFile],
    url: Optional[str],
) -> ProcessResponse:
    """Shared logic for processing a document from file or URL."""
    if file is None and not url:
        raise HTTPException(status_code=422, detail="Provide either 'file' or 'url'.")
    if file is not None and url:
        raise HTTPException(status_code=422, detail="Provide 'file' OR 'url', not both.")

    # ── File upload path ──────────────────────────────────────────────────────
    if file is not None:
        suffix = Path(file.filename or "document").suffix or ".pdf"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(await file.read())
            tmp_path = tmp.name

        try:
            result = await process_document(
                source=tmp_path,
                filename=file.filename,
                source_type="upload",
            )
        finally:
            Path(tmp_path).unlink(missing_ok=True)

        return result

    # ── URL path ──────────────────────────────────────────────────────────────
    logger.info("Fetching document from URL: %s", url)
    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=60.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
    except httpx.HTTPStatusError as e:
        raise HTTPException(
            status_code=502,
            detail=f"Failed to fetch URL — HTTP {e.response.status_code}",
        ) from e
    except httpx.RequestError as e:
        raise HTTPException(status_code=502, detail=f"Failed to reach URL: {e}") from e

    # Determine file extension from Content-Type or URL
    content_type = resp.headers.get("content-type", "")
    ext_map = {
        "application/pdf": ".pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
        "text/html": ".html",
    }
    suffix = ext_map.get(content_type.split(";")[0].strip(), "")
    if not suffix:
        suffix = Path(url.split("?")[0]).suffix or ".pdf"

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(resp.content)
        tmp_path = tmp.name

    try:
        result = await process_document(
            source=tmp_path,
            filename=url.split("/")[-1].split("?")[0] or "document",
            source_type="url",
        )
    finally:
        Path(tmp_path).unlink(missing_ok=True)

    return result


@app.post(
    "/process",
    response_model=ProcessResponse,
    tags=["processing"],
    summary="Parse a document into RAG-ready chunks and image captions",
    dependencies=[Depends(verify_api_key)],
)
async def process(
    file: Optional[UploadFile] = File(None, description="PDF / DOCX / PPTX / XLSX / HTML"),
    url: Optional[str] = Form(None, description="Public URL to a document"),
) -> ProcessResponse:
    """
    Accepts **either** a file upload **or** a URL (not both).

    Returns:
    - `chunks`  — semantic text/table/image-description chunks ready for embedding
    - `images`  — base64 PNG + AI-generated caption for each extracted figure
    - `stats`   — page count, chunk count, image count
    """
    return await _process_source(file, url)


@app.post(
    "/process-and-ingest",
    tags=["processing"],
    summary="Parse a document and auto-ingest into Convex RAG backend",
    dependencies=[Depends(verify_api_key)],
)
async def process_and_ingest(
    file: Optional[UploadFile] = File(None, description="PDF / DOCX / PPTX / XLSX / HTML"),
    url: Optional[str] = Form(None, description="Public URL to a document"),
    namespace: str = Form("general", description="RAG namespace for ingestion"),
    title: str = Form("", description="Document title for RAG metadata"),
    convexDocumentId: str = Form("", description="Convex document ID for progress updates"),
) -> dict:
    """
    Processes the document AND ingests results into the Convex RAG backend.
    Sends progress updates to Convex during processing.
    Returns the processing result plus ingestion status.
    """
    await _report_progress(convexDocumentId, "Parsing document", 10)
    result = await _process_source(file, url)

    await _report_progress(convexDocumentId, "Ingesting into knowledge base", 60)
    ingest_status = await _ingest_to_convex(result, namespace, title, convexDocumentId)

    await _report_progress(convexDocumentId, "Done", 100)

    return {
        "document_id": result.document_id,
        "filename": result.filename,
        "stats": result.stats.model_dump(),
        "ingestion": ingest_status,
    }
