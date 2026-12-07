"""Extraction (spec #23 §8): the ``Extractor`` interface and the foundation's ``FixtureExtractor``.

The worker hands an extractor the Upload's file with its metadata already stripped
(``strip_metadata``, ADR 0008) and stores the ``ExtractionResult`` it returns.
``open_extractor`` picks one from the settings: ``FixtureExtractor`` (default, offline) or
``GeminiExtractor`` (free AI Studio key, fake reports only; ADR 0010).
"""

from medisynth.extraction.base import ExtractionInput, Extractor
from medisynth.extraction.factory import open_extractor
from medisynth.extraction.fixtures import FixtureExtractor
from medisynth.extraction.metadata import UnreadableFile, strip_metadata

__all__ = [
    "ExtractionInput",
    "Extractor",
    "FixtureExtractor",
    "UnreadableFile",
    "open_extractor",
    "strip_metadata",
]
