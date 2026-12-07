"""Choosing the worker's extractor from ``ExtractorSettings.extractor``.

- ``fixture`` (default): ``FixtureExtractor``, answers from the committed answer keys, offline.
- ``gemini``: ``GeminiExtractor`` on a free AI Studio key, FAKE REPORTS ONLY (see
  ``extraction/gemini.py``). When Gemini fails (no network, quota), a sample file still gets its
  answer key from ``FixtureExtractor``, so the demo works offline; any other file fails and the
  worker retries.

A provider for real reports (Vertex AI in asia-south1, Claude on Bedrock) is one more branch
here, behind the same ``Extractor`` interface.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx

from medisynth.domain.extraction import ExtractionResult
from medisynth.extraction.base import ExtractionInput, Extractor
from medisynth.extraction.fixtures import FixtureExtractor
from medisynth.extraction.gemini import GeminiExtractor
from medisynth.settings import ExtractorSettings


class ExtractorNotConfigured(Exception):
    """The settings name an extractor that can't be used as configured."""


class OfflineFallback:
    """``primary``, or for a sample file ``fallback``'s answer key when ``primary`` fails (no
    network, quota, a bad answer). Any other file re-raises, and the worker retries."""

    def __init__(self, primary: Extractor, fallback: FixtureExtractor) -> None:
        self._primary = primary
        self._fallback = fallback

    async def extract(self, file: ExtractionInput) -> ExtractionResult:
        try:
            return await self._primary.extract(file)
        except Exception:
            known = self._fallback.answer_key(file.sha256)
            if known is None:
                raise
            return known


@asynccontextmanager
async def open_extractor(
    settings: ExtractorSettings, *, http: httpx.AsyncClient | None = None
) -> AsyncIterator[Extractor]:
    """The configured extractor, open for the worker's lifetime. ``http`` is for tests."""
    fixtures = FixtureExtractor(settings.extractor_fixtures)
    if settings.extractor == "fixture":
        yield fixtures
        return
    if settings.gemini_api_key is None:
        raise ExtractorNotConfigured("MEDISYNTH_EXTRACTOR=gemini needs MEDISYNTH_GEMINI_API_KEY")
    if not settings.gemini_fake_reports_only:
        raise ExtractorNotConfigured(
            "The free Gemini key must never receive real patient reports. Set"
            " MEDISYNTH_GEMINI_FAKE_REPORTS_ONLY=true only where every Upload is synthetic."
        )
    gemini = GeminiExtractor(
        api_key=settings.gemini_api_key.get_secret_value(), model=settings.gemini_model, http=http
    )
    try:
        yield OfflineFallback(gemini, fixtures)
    finally:
        await gemini.close()
