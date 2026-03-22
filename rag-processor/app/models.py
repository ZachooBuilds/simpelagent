from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from enum import Enum


class ChunkType(str, Enum):
    text = "text"
    title = "title"
    table = "table"
    caption = "caption"
    image_description = "image_description"
    list_item = "list_item"
    code = "code"


class Chunk(BaseModel):
    id: str
    type: ChunkType
    content: str
    page: Optional[int] = None
    metadata: Dict[str, Any] = {}


class ImageResult(BaseModel):
    id: str
    page: Optional[int] = None
    figure_type: str          # e.g. bar_chart, pie_chart, photograph, diagram
    base64: str               # PNG encoded as base64 string
    mime_type: str = "image/png"
    caption: str              # AI-generated via vision model
    description_chunk_id: str # links to a Chunk of type image_description


class ProcessStats(BaseModel):
    total_chunks: int
    total_images: int
    pages_processed: int
    source_type: str          # "upload" or "url"


class ProcessResponse(BaseModel):
    document_id: str
    filename: str
    chunks: List[Chunk]
    images: List[ImageResult]
    stats: ProcessStats
