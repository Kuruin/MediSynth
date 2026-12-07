"""Which extractor the worker uses is a setting (``MEDISYNTH_EXTRACTOR``), so a provider with
India-region, no-training terms (Vertex AI, Bedrock) can replace the free Gemini key later.
The fixture extractor is the default, and the offline fallback behind Gemini."""

import hashlib
import json
from pathlib import Path
from typing import Any

import httpx
import pytest

from medisynth.domain.extraction import UNRECOGNISED
from medisynth.extraction import ExtractionInput, FixtureExtractor, open_extractor
from medisynth.extraction.factory import ExtractorNotConfigured
from medisynth.extraction.gemini import GeminiFailed
from medisynth.settings import WorkerSettings

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "synthetic-reports"
SAMPLE = (FIXTURES / "S001.pdf").read_bytes()


def settings(**values: Any) -> WorkerSettings:
    return WorkerSettings(_env_file=None, supabase_secret_key="test", **values)  # pyright: ignore[reportCallIssue]


def file(content: bytes) -> ExtractionInput:
    return ExtractionInput(
        content=content, mime_type="application/pdf", sha256=hashlib.sha256(content).hexdigest()
    )


async def sample_answer() -> Any:
    return await FixtureExtractor(FIXTURES).extract(file(SAMPLE))


def gemini_http(handler: Any) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def unreachable(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("no Wi-Fi", request=request)


GEMINI = {
    "extractor": "gemini",
    "gemini_api_key": "test-key",
    "gemini_fake_reports_only": True,
}


def test_the_provider_is_read_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MEDISYNTH_EXTRACTOR", "gemini")
    monkeypatch.setenv("MEDISYNTH_GEMINI_API_KEY", "from-env")

    loaded = settings()

    assert loaded.extractor == "gemini"
    assert loaded.gemini_api_key is not None
    assert loaded.gemini_api_key.get_secret_value() == "from-env"
    assert "from-env" not in repr(loaded)


async def test_the_fixture_extractor_is_the_default() -> None:
    async with open_extractor(settings(extractor_fixtures=FIXTURES)) as extractor:
        assert await extractor.extract(file(SAMPLE)) == await sample_answer()


async def test_gemini_needs_a_key() -> None:
    with pytest.raises(ExtractorNotConfigured, match="MEDISYNTH_GEMINI_API_KEY"):
        async with open_extractor(settings(**{**GEMINI, "gemini_api_key": None})):
            pass


async def test_gemini_is_refused_unless_the_deployment_says_fake_reports_only() -> None:
    with pytest.raises(ExtractorNotConfigured, match="MEDISYNTH_GEMINI_FAKE_REPORTS_ONLY"):
        async with open_extractor(settings(**{**GEMINI, "gemini_fake_reports_only": False})):
            pass


async def test_gemini_reads_the_file_with_the_configured_model() -> None:
    paths: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        text = json.dumps({"reports": []})
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})

    configured = settings(**GEMINI, gemini_model="gemini-x")
    async with open_extractor(configured, http=gemini_http(answer)) as extractor:
        assert await extractor.extract(file(b"%PDF unknown")) == UNRECOGNISED

    assert paths == ["/v1beta/models/gemini-x:generateContent"]


async def test_offline_a_sample_file_still_gets_its_answer_key() -> None:
    configured = settings(**GEMINI, extractor_fixtures=FIXTURES)
    async with open_extractor(configured, http=gemini_http(unreachable)) as extractor:
        assert await extractor.extract(file(SAMPLE)) == await sample_answer()


async def test_offline_any_other_file_fails_so_the_worker_retries() -> None:
    configured = settings(**GEMINI, extractor_fixtures=FIXTURES)
    async with open_extractor(configured, http=gemini_http(unreachable)) as extractor:
        with pytest.raises(GeminiFailed):
            await extractor.extract(file(b"%PDF unknown"))
