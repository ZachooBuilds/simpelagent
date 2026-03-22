"""
Vision captioning using Fireworks AI vision model.

The prompt is tuned to produce concise, RAG-optimised descriptions rather
than verbose alt-text, so captions embed well in a vector store.
"""

import os
import base64
import logging
from io import BytesIO

import httpx
from PIL import Image

logger = logging.getLogger(__name__)

FIREWORKS_API_KEY = os.getenv("FIREWORKS_API_KEY", "")
FIREWORKS_VISION_MODEL = os.getenv(
    "FIREWORKS_VISION_MODEL",
    "accounts/fireworks/models/phi-4-multimodal-instruct",
)
FIREWORKS_BASE_URL = "https://api.fireworks.ai/inference/v1"

# Prompt templates per figure category (falls back to generic)
PROMPTS: dict[str, str] = {
    "bar_chart": (
        "Describe this bar chart for a document search index. "
        "State what is being measured, the axis labels, approximate values of the tallest/shortest bars, "
        "and the main trend or conclusion. Be concise (2-3 sentences)."
    ),
    "pie_chart": (
        "Describe this pie chart for a document search index. "
        "State what is being measured, the largest and smallest segments with approximate percentages, "
        "and the key takeaway. Be concise (2-3 sentences)."
    ),
    "line_chart": (
        "Describe this line chart for a document search index. "
        "State what is plotted on each axis, the time range if present, the trend direction, "
        "and any notable peaks or troughs. Be concise (2-3 sentences)."
    ),
    "table": (
        "Describe this table image for a document search index. "
        "State the column headers, the approximate number of rows, and the key data or finding shown. "
        "Be concise (2-3 sentences)."
    ),
    "diagram": (
        "Describe this diagram for a document search index. "
        "Explain what system, process, or concept it depicts and the key components or steps shown. "
        "Be concise (2-3 sentences)."
    ),
    "photograph": (
        "Describe this photograph for a document search index. "
        "State the main subject, setting, and any text or labels visible. "
        "Be concise (2-3 sentences)."
    ),
}

GENERIC_PROMPT = (
    "Describe this image from a document for a search index. "
    "State what it shows, any key labels or data visible, and its likely purpose in the document. "
    "Be concise (2-3 sentences)."
)


async def generate_caption(pil_image: Image.Image, figure_type: str = "figure") -> str:
    """
    Send a PIL image to the Fireworks vision model and return a caption string.
    Uses the OpenAI-compatible chat completions API.
    Falls back gracefully with an error note if Fireworks is unavailable.
    """
    if not FIREWORKS_API_KEY:
        return "[Vision captioning unavailable — FIREWORKS_API_KEY not set]"

    # Encode image to base64 PNG
    buffer = BytesIO()
    pil_image.save(buffer, format="PNG")
    b64 = base64.b64encode(buffer.getvalue()).decode("utf-8")

    prompt = PROMPTS.get(figure_type.lower(), GENERIC_PROMPT)

    payload = {
        "model": FIREWORKS_VISION_MODEL,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {
                        "type": "image_url",
                        "image_url": {
                            "url": f"data:image/png;base64,{b64}",
                        },
                    },
                ],
            }
        ],
        "max_tokens": 200,
        "temperature": 0.2,
    }

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            resp = await client.post(
                f"{FIREWORKS_BASE_URL}/chat/completions",
                json=payload,
                headers={
                    "Authorization": f"Bearer {FIREWORKS_API_KEY}",
                    "Content-Type": "application/json",
                },
            )
            resp.raise_for_status()
            data = resp.json()
            caption = data["choices"][0]["message"]["content"].strip()
            logger.info("Caption generated (%d chars) for figure_type=%s", len(caption), figure_type)
            return caption

    except httpx.HTTPStatusError as e:
        logger.error("Fireworks HTTP error: %s", e)
        return f"[Vision captioning unavailable — HTTP {e.response.status_code}]"
    except httpx.ConnectError:
        logger.error("Cannot reach Fireworks API at %s", FIREWORKS_BASE_URL)
        return "[Vision captioning unavailable — Fireworks API not reachable]"
    except Exception as e:  # noqa: BLE001
        logger.error("Caption generation failed: %s", e)
        return f"[Caption generation failed: {type(e).__name__}]"


async def check_vision_health() -> dict:
    """Return Fireworks vision model status — used in /health endpoint."""
    if not FIREWORKS_API_KEY:
        return {"status": "unconfigured", "error": "FIREWORKS_API_KEY not set"}
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{FIREWORKS_BASE_URL}/models",
                headers={"Authorization": f"Bearer {FIREWORKS_API_KEY}"},
            )
            resp.raise_for_status()
            return {"status": "ok", "model": FIREWORKS_VISION_MODEL}
    except Exception as e:  # noqa: BLE001
        return {"status": "unavailable", "error": str(e)}
