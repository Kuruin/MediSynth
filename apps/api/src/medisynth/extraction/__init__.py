"""Extraction (spec #23 §8): the ``Extractor`` interface and the foundation's ``FixtureExtractor``.

The worker hands an extractor the Upload's file with its metadata already stripped
(``strip_metadata``, ADR 0008) and stores the ``ExtractionResult`` it returns. The real,
model-based extractor replaces ``FixtureExtractor`` later without schema changes.
"""

from medisynth.extraction.base import ExtractionInput, Extractor
from medisynth.extraction.fixtures import FixtureExtractor
from medisynth.extraction.metadata import UnreadableFile, strip_metadata

__all__ = [
    "ExtractionInput",
    "Extractor",
    "FixtureExtractor",
    "UnreadableFile",
    "strip_metadata",
]
