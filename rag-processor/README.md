# RAG Document Processing Microservice

A private, self-hosted Python FastAPI service that converts documents into
RAG-ready text chunks + AI-captioned image extracts, ready to feed into a
Convex vector store.

## Architecture

```
Convex HTTP Action
      │
      │ POST /ingest  (file or URL)
      ▼
┌─────────────────────────┐
│  FastAPI  :8000         │  ← this service
│  ─────────────────────  │
│  Docling (parsing)      │
│  HybridChunker          │
│  Table → Markdown       │
│  Figure extraction      │
└─────────┬───────────────┘
          │ POST /api/generate (image + prompt)
          ▼
┌─────────────────────────┐
│  Ollama  :11434         │  ← local vision model (LLaVA)
│  llava:7b (default)     │
└─────────────────────────┘
```

## Quick Start

### 1. Configure environment
```bash
cp .env.example .env
# Edit .env — at minimum set API_KEY
```

### 2. Start services
```bash
docker compose up --build
```

On first boot, Docker will:
- Build the FastAPI image and **bake in Docling's AI models** (~1.5 GB)
- Pull Ollama and download `llava:7b` (~4 GB) into a named volume

Subsequent starts are fast (models cached in volumes).

### 3. Test locally
```bash
# Health check
curl http://localhost:8000/health

# Process a PDF via URL
curl -X POST http://localhost:8000/process \
  -H "Authorization: Bearer your-api-key" \
  -F "url=https://arxiv.org/pdf/2408.09869"

# Process a local file
curl -X POST http://localhost:8000/process \
  -H "Authorization: Bearer your-api-key" \
  -F "file=@/path/to/document.pdf"
```

## Convex Integration

### Environment variables (in Convex dashboard or `.env.local`)
```
RAG_PROCESSOR_URL=http://your-server:8000
RAG_API_KEY=your-api-key
```

### Register the HTTP action (`convex/http.ts`)
```typescript
import { httpRouter } from "convex/server";
import { ingestDocument } from "./ingestDocument";

const http = httpRouter();
http.route({ path: "/ingest", method: "POST", handler: ingestDocument });
export default http;
```

### Call from your frontend
```typescript
// Ingest by URL (e.g. after uploading to Convex storage)
const storageUrl = await convex.query(api.files.getUrl, { storageId });
await fetch(`https://your-app.convex.site/ingest`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: storageUrl }),
});
```

## Vision Model Options

| Model          | VRAM / RAM | Quality  | Speed (CPU) |
|----------------|-----------|----------|-------------|
| `llava:7b`     | 4 GB      | ★★★★☆   | ~8 s/image  |
| `llava:13b`    | 7 GB      | ★★★★★   | ~15 s/image |
| `llava-phi3`   | 2.5 GB    | ★★★☆☆   | ~4 s/image  |
| `moondream`    | 1.7 GB    | ★★☆☆☆   | ~2 s/image  |

Change model in `.env`:
```
VISION_MODEL=llava-phi3
```

## GPU Acceleration

Uncomment the `deploy` block in `docker-compose.yml` for the `ollama` service.
Docling's layout + table models also benefit from GPU — add a GPU passthrough
to the `rag-processor` service similarly.

## Supported Document Formats

| Format | Text | Tables | Images |
|--------|------|--------|--------|
| PDF    | ✅   | ✅     | ✅     |
| DOCX   | ✅   | ✅     | ✅     |
| PPTX   | ✅   | ✅     | ✅     |
| XLSX   | ✅   | ✅     | —      |
| HTML   | ✅   | ✅     | —      |
| Images (PNG/JPG) | ✅ (OCR) | — | ✅ |

## Response Schema

```json
{
  "document_id": "uuid",
  "filename": "report.pdf",
  "chunks": [
    {
      "id": "uuid",
      "type": "text | title | table | image_description | ...",
      "content": "...",
      "page": 3,
      "metadata": {}
    }
  ],
  "images": [
    {
      "id": "uuid",
      "page": 4,
      "figure_type": "bar_chart",
      "base64": "iVBORw0K...",
      "mime_type": "image/png",
      "caption": "This bar chart shows quarterly revenue...",
      "description_chunk_id": "uuid"   ← links to an image_description chunk
    }
  ],
  "stats": {
    "total_chunks": 42,
    "total_images": 5,
    "pages_processed": 12,
    "source_type": "upload"
  }
}
```
