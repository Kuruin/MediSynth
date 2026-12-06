"""Uploads (GLOSSARY; spec #23 §6.2): the files a Patient sends, before extraction."""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID

UPLOADS_BUCKET = "uploads"
"""The private Storage bucket. Each file lives at ``{patient_id}/{upload_id}``."""

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
"""20 MiB, also the bucket's own limit."""

MimeType = Literal["application/pdf", "image/jpeg", "image/png"]

UploadStatus = Literal["awaiting_file", "queued", "processing", "processed", "failed", "deleting"]
"""``awaiting_file`` until the file is in Storage, then ``queued`` for the worker.
``deleting`` once the Patient asked to delete it: hidden from them, never processed again."""

UploadSource = Literal["web", "whatsapp"]


@dataclass(frozen=True)
class NewUpload:
    sha256: str
    """Lower-case hex SHA-256 of the file, computed by the browser."""
    mime_type: MimeType
    size_bytes: int


@dataclass(frozen=True)
class Upload:
    id: UUID
    patient_id: UUID
    storage_path: str
    sha256: str
    mime_type: MimeType
    size_bytes: int
    source: UploadSource
    status: UploadStatus
    error: str | None
    """A safe error code when ``failed``, never patient content."""
    created_at: datetime
    processed_at: datetime | None
