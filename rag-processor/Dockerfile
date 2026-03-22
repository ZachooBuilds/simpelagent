# ─────────────────────────────────────────────────────────────────────────────
# Stage 1 — build / install dependencies
# Using slim base; Docling's ML deps add ~2 GB so we cache them in their own
# layer to keep rebuilds fast after code changes.
# ─────────────────────────────────────────────────────────────────────────────
FROM python:3.11-slim AS builder

WORKDIR /build

# System libraries needed by Pillow, lxml, and PyMuPDF
RUN apt-get update && apt-get install -y --no-install-recommends \
        gcc \
        g++ \
        libglib2.0-0 \
        libsm6 \
        libxrender1 \
        libxext6 \
        libgl1 \
        poppler-utils \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

# Install into a venv so we can copy cleanly to the final stage
RUN python -m venv /venv && \
    /venv/bin/pip install --upgrade pip && \
    /venv/bin/pip install --no-cache-dir -r requirements.txt

# Pre-download Docling AI models during build so the container starts instantly
RUN /venv/bin/python -c "from docling.document_converter import DocumentConverter; DocumentConverter()"

# ─────────────────────────────────────────────────────────────────────────────
# Stage 2 — runtime image
# ─────────────────────────────────────────────────────────────────────────────
FROM python:3.11-slim AS runtime

WORKDIR /app

# Same runtime libs (not build tools)
RUN apt-get update && apt-get install -y --no-install-recommends \
        libglib2.0-0 \
        libsm6 \
        libxrender1 \
        libxext6 \
        libgl1 \
        poppler-utils \
    && rm -rf /var/lib/apt/lists/*

# Copy venv (with models baked in)
COPY --from=builder /venv /venv
COPY --from=builder /root/.cache /root/.cache   

ENV PATH="/venv/bin:$PATH"
ENV PYTHONUNBUFFERED=1
ENV PYTHONDONTWRITEBYTECODE=1

# Copy application code
COPY app/ ./app/

EXPOSE 8000

# Single worker — Docling + EasyOCR + PyTorch is very memory-heavy on CPU.
# Increase timeout to 600s to allow large document processing.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--timeout-keep-alive", "600"]
