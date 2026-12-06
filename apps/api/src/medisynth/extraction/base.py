"""The ``Extractor`` interface."""

from dataclasses import dataclass
from typing import Protocol

from medisynth.domain.extraction import ExtractionResult
from medisynth.domain.uploads import MimeType


@dataclass(frozen=True)
class ExtractionInput:
    content: bytes
    """The file, with its metadata stripped."""
    mime_type: MimeType
    sha256: str
    """SHA-256 of the file as the Patient uploaded it (before stripping)."""


class Extractor(Protocol):
    async def extract(self, file: ExtractionInput) -> ExtractionResult:
        """The Reports and Findings in the file. Raises on failure; the worker retries."""
        ...
