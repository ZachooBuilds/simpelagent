"""
Document parsing pipeline using Docling.

Handles:
  • Text extraction with HybridChunker (semantic, token-bounded chunks)
  • Table extraction → Markdown representation
  • Picture/figure extraction → PIL Images → base64 + AI caption
  • Figure type classification (bar_chart, photograph, diagram, …)

Supports both local file paths and remote URLs as sources.
"""

import logging
import os
import uuid
from io import BytesIO
from pathlib import Path
from typing import Optional

import httpx
from PIL import Image

from docling.chunking import HybridChunker
from docling.datamodel.base_models import InputFormat
from docling.datamodel.pipeline_options import PdfPipelineOptions
from docling.document_converter import DocumentConverter, PdfFormatOption
from docling_core.types.doc import DocItemLabel, PictureItem, TableItem, TextItem

from app.models import Chunk, ChunkType, ImageResult, ProcessResponse, ProcessStats
from app.vision import generate_caption

logger = logging.getLogger(__name__)

# ── Docling label → our ChunkType ────────────────────────────────────────────

LABEL_TO_CHUNK_TYPE: dict[DocItemLabel, ChunkType] = {
    DocItemLabel.TITLE: ChunkType.title,
    DocItemLabel.SECTION_HEADER: ChunkType.title,
    DocItemLabel.TEXT: ChunkType.text,
    DocItemLabel.PARAGRAPH: ChunkType.text,
    DocItemLabel.LIST_ITEM: ChunkType.list_item,
    DocItemLabel.CAPTION: ChunkType.caption,
    DocItemLabel.CODE: ChunkType.code,
    DocItemLabel.TABLE: ChunkType.table,
    DocItemLabel.PICTURE: ChunkType.image_description,
}

# ── Tokenizer for HybridChunker ───────────────────────────────────────────────
# Uses a fast sentence-transformer tokenizer locally — no API calls.
TOKENIZER = os.getenv("CHUNKER_TOKENIZER", "BAAI/bge-small-en-v1.5")
MAX_TOKENS = int(os.getenv("CHUNK_MAX_TOKENS", "512"))


def _build_converter() -> DocumentConverter:
    pipeline_options = PdfPipelineOptions()
    pipeline_options.generate_picture_images = True   # extract figures as PIL images
    pipeline_options.generate_table_images = False    # we use Markdown for tables
    pipeline_options.images_scale = 2.0               # higher res → better captions

    return DocumentConverter(
        format_options={
            InputFormat.PDF: PdfFormatOption(pipeline_options=pipeline_options),
        }
    )


def _figure_type_from_item(item: PictureItem) -> str:
    """
    Extract the predicted figure class from Docling's classifier annotations.
    Falls back to 'figure' if none present.
    """
    try:
        for ann in item.annotations or []:
            predicted = getattr(ann, "predicted_class", None)
            if predicted:
                return str(predicted).lower().replace(" ", "_")
    except Exception:  # noqa: BLE001
        pass
    return "figure"


def _page_no(item) -> Optional[int]:
    try:
        if item.prov:
            return item.prov[0].page_no
    except Exception:  # noqa: BLE001
        pass
    return None


async def process_document(
    source: str,
    filename: Optional[str] = None,
    source_type: str = "upload",
) -> ProcessResponse:
    """
    Full pipeline: parse → chunk → extract images → caption images.

    Args:
        source:      Local file path OR remote URL.
        filename:    Display name for the document.
        source_type: "upload" | "url"  — recorded in stats.
    """
    doc_id = str(uuid.uuid4())
    logger.info("Processing document id=%s source_type=%s", doc_id, source_type)

    converter = _build_converter()
    conv_result = converter.convert(source)
    doc = conv_result.document

    pages_processed = len(doc.pages) if doc.pages else 0
    logger.info("Docling conversion complete — %d pages", pages_processed)

    chunks: list[Chunk] = []
    images: list[ImageResult] = []

    # ── 1. Semantic text chunks via HybridChunker ─────────────────────────────
    chunker = HybridChunker(tokenizer=TOKENIZER, max_tokens=MAX_TOKENS)
    for raw_chunk in chunker.chunk(doc):
        chunk_type = ChunkType.text
        page = None

        # Try to pull page number and label from the first associated doc item
        try:
            if raw_chunk.meta and raw_chunk.meta.doc_items:
                first_item = raw_chunk.meta.doc_items[0]
                chunk_type = LABEL_TO_CHUNK_TYPE.get(first_item.label, ChunkType.text)
                page = _page_no(first_item)
        except Exception:  # noqa: BLE001
            pass

        chunks.append(
            Chunk(
                id=str(uuid.uuid4()),
                type=chunk_type,
                content=raw_chunk.text.strip(),
                page=page,
                metadata={
                    "headings": getattr(getattr(raw_chunk, "meta", None), "headings", []) or [],
                },
            )
        )

    logger.info("Produced %d text/table chunks", len(chunks))

    # ── 2. Tables as explicit Markdown chunks ─────────────────────────────────
    for table in doc.tables:
        try:
            md = table.export_to_markdown()
        except Exception:  # noqa: BLE001
            md = str(table)

        page = _page_no(table)
        chunks.append(
            Chunk(
                id=str(uuid.uuid4()),
                type=ChunkType.table,
                content=md,
                page=page,
                metadata={"format": "markdown_table"},
            )
        )

    # ── 3. Pictures: extract → caption → store ────────────────────────────────
    for element, _level in doc.iterate_items():
        if not isinstance(element, PictureItem):
            continue

        try:
            pil_image: Optional[Image.Image] = element.image.pil_image if element.image else None
        except Exception:  # noqa: BLE001
            pil_image = None

        if pil_image is None:
            logger.debug("Skipping picture with no image data")
            continue

        figure_type = _figure_type_from_item(element)
        page = _page_no(element)

        # Generate AI caption (async, calls local Ollama)
        caption = await generate_caption(pil_image, figure_type)

        # Encode to base64 PNG for transport
        buf = BytesIO()
        pil_image.save(buf, format="PNG")
        b64 = __import__("base64").b64encode(buf.getvalue()).decode("utf-8")

        # Create a text chunk so this image is reachable in text-only RAG pipelines
        desc_chunk_id = str(uuid.uuid4())
        chunks.append(
            Chunk(
                id=desc_chunk_id,
                type=ChunkType.image_description,
                content=f"[Figure — {figure_type} — page {page}] {caption}",
                page=page,
                metadata={
                    "figure_type": figure_type,
                    "has_image": True,
                },
            )
        )

        images.append(
            ImageResult(
                id=str(uuid.uuid4()),
                page=page,
                figure_type=figure_type,
                base64=b64,
                mime_type="image/png",
                caption=caption,
                description_chunk_id=desc_chunk_id,
            )
        )

    logger.info("Extracted %d images", len(images))

    if not filename:
        filename = Path(source).name if not source.startswith("http") else source.split("/")[-1].split("?")[0]

    return ProcessResponse(
        document_id=doc_id,
        filename=filename,
        chunks=chunks,
        images=images,
        stats=ProcessStats(
            total_chunks=len(chunks),
            total_images=len(images),
            pages_processed=pages_processed,
            source_type=source_type,
        ),
    )
