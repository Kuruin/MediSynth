"""``GeminiExtractor``: reads a file with the Gemini API (free AI Studio key, fake reports only).

The Gemini API is replaced by an ``httpx.MockTransport``, so these tests never leave the machine.
"""

import base64
import json
from datetime import date
from typing import Any

import httpx
import pytest

from medisynth.domain.extraction import (
    UNRECOGNISED,
    ExtractedReport,
    ExtractionResult,
    MedicationFinding,
    PatientSummary,
    TestFinding,
)
from medisynth.extraction import ExtractionInput
from medisynth.extraction.gemini import GeminiExtractor, GeminiFailed

FILE = ExtractionInput(content=b"%PDF-1.7 fake", mime_type="application/pdf", sha256="0" * 64)

SUMMARY = {
    "en": "Your triglycerides are above the printed range.",
    "hi": "आपके ट्राइग्लिसराइड छपी हुई सीमा से ऊपर हैं।",
    "mr": "तुमचे ट्रायग्लिसराइड छापलेल्या मर्यादेपेक्षा जास्त आहेत.",
}

LAB_REPORT: dict[str, Any] = {
    "report_type": "lab_report",
    "report_date": "2025-02-19",
    "pages": [1],
    "patient_name_as_printed": "Anjali Iyer",
    "tests": [
        {
            "test_as_printed": "TG",
            "value_as_printed": "179",
            "unit": "mg/dL",
            "range_as_printed": "Normal: < 150",
            "flagged_on_report": True,
            "catalogue_test": "Triglycerides",
            "abnormal_vs_range": True,
        },
        {
            "test_as_printed": "Lp(a)",
            "value_as_printed": "12",
            "unit": None,
            "range_as_printed": None,
            "flagged_on_report": None,
            "catalogue_test": "Lipoprotein (a)",
            "abnormal_vs_range": None,
        },
    ],
    "medications": [],
    "patient_summary": SUMMARY,
}

PRESCRIPTION: dict[str, Any] = {
    "report_type": "prescription",
    "report_date": None,
    "pages": [2],
    "patient_name_as_printed": None,
    "tests": [],
    "medications": [
        {
            "name_as_printed": "Tab. Metformin",
            "dose": "500 mg",
            "frequency": "1-0-1",
            "duration": "30 days",
            "instructions": "",
        }
    ],
    "patient_summary": SUMMARY,
}


def _answer(payload: object) -> httpx.Response:
    text = payload if isinstance(payload, str) else json.dumps(payload)
    return httpx.Response(
        200,
        json={"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}]},
    )


class FakeGemini:
    """Answers every request with ``response`` and keeps the requests it was sent."""

    def __init__(self, response: httpx.Response) -> None:
        self.response = response
        self.requests: list[httpx.Request] = []

    def extractor(self, model: str = "gemini-test") -> GeminiExtractor:
        http = httpx.AsyncClient(transport=httpx.MockTransport(self._handle))
        return GeminiExtractor(api_key="test-key", model=model, http=http)

    def _handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.response


async def test_a_report_becomes_reports_findings_and_a_summary_in_three_languages() -> None:
    gemini = FakeGemini(_answer({"reports": [LAB_REPORT, PRESCRIPTION]}))

    result = await gemini.extractor().extract(FILE)

    summary = PatientSummary(**SUMMARY)
    assert result == ExtractionResult(
        reports=(
            ExtractedReport(
                report_type="lab_report",
                report_date=date(2025, 2, 19),
                pages=(1,),
                patient_name_as_printed="Anjali Iyer",
                findings=(
                    TestFinding(
                        test_as_printed="TG",
                        value_as_printed="179",
                        unit="mg/dL",
                        range_as_printed="Normal: < 150",
                        flagged_on_report=True,
                        catalogue_test="Triglycerides",
                        abnormal_vs_range=True,
                    ),
                    # Not a Catalogue test: kept as printed, with no match.
                    TestFinding(test_as_printed="Lp(a)", value_as_printed="12"),
                ),
                patient_summary=summary,
            ),
            ExtractedReport(
                report_type="prescription",
                pages=(2,),
                findings=(
                    MedicationFinding(
                        name_as_printed="Tab. Metformin",
                        dose="500 mg",
                        frequency="1-0-1",
                        duration="30 days",
                    ),
                ),
                patient_summary=summary,
            ),
        )
    )


@pytest.mark.parametrize(
    ("mime_type", "content"),
    [("application/pdf", b"%PDF-1.7 fake"), ("image/jpeg", b"\xff\xd8 photo")],
)
async def test_the_file_is_sent_inline_with_its_type_and_the_key_stays_out_of_the_url(
    mime_type: str, content: bytes
) -> None:
    gemini = FakeGemini(_answer({"reports": [LAB_REPORT]}))

    await gemini.extractor(model="gemini-flash-latest").extract(
        ExtractionInput(content=content, mime_type=mime_type, sha256="0" * 64)  # pyright: ignore[reportArgumentType]
    )

    [request] = gemini.requests
    assert request.url.path == "/v1beta/models/gemini-flash-latest:generateContent"
    assert "test-key" not in str(request.url)
    assert request.headers["x-goog-api-key"] == "test-key"
    body = json.loads(request.content)
    inline = body["contents"][0]["parts"][0]["inline_data"]
    assert inline == {"mime_type": mime_type, "data": base64.b64encode(content).decode()}
    assert body["generationConfig"]["responseMimeType"] == "application/json"


async def test_a_file_with_no_reports_is_unrecognised() -> None:
    gemini = FakeGemini(_answer({"reports": []}))

    assert await gemini.extractor().extract(FILE) == UNRECOGNISED


async def test_a_report_without_a_summary_in_every_language_gets_none() -> None:
    partial = {**LAB_REPORT, "patient_summary": {"en": "Fine.", "hi": "", "mr": "ठीक."}}
    gemini = FakeGemini(_answer({"reports": [partial]}))

    [report] = (await gemini.extractor().extract(FILE)).reports

    assert report.patient_summary is None


@pytest.mark.parametrize(
    "response",
    [
        _answer("not json"),
        _answer({"reports": [{"report_type": "horoscope"}]}),
        httpx.Response(200, json={"candidates": [{"finishReason": "SAFETY"}]}),
        httpx.Response(429, json={"error": {"message": "quota"}}),
        httpx.Response(500, text="boom"),
    ],
    ids=["not-json", "wrong-shape", "no-content", "rate-limited", "server-error"],
)
async def test_a_bad_answer_fails_so_the_worker_retries(response: httpx.Response) -> None:
    with pytest.raises(GeminiFailed):
        await FakeGemini(response).extractor().extract(FILE)


async def test_a_failure_never_carries_the_answer_text() -> None:
    gemini = FakeGemini(_answer({"reports": [{"report_type": "Anjali Iyer"}]}))

    with pytest.raises(GeminiFailed) as failed:
        await gemini.extractor().extract(FILE)

    assert "Anjali" not in str(failed.value)
    assert failed.value.__cause__ is None


async def test_a_date_that_is_not_a_real_date_is_dropped_not_fatal() -> None:
    gemini = FakeGemini(_answer({"reports": [{**LAB_REPORT, "report_date": "19/02/2025"}]}))

    [report] = (await gemini.extractor().extract(FILE)).reports

    assert report.report_date is None
    assert len(report.findings) == 2


async def test_the_summary_is_asked_for_after_the_findings() -> None:
    gemini = FakeGemini(_answer({"reports": [LAB_REPORT]}))

    await gemini.extractor().extract(FILE)

    report_schema = json.loads(gemini.requests[0].content)["generationConfig"]["responseSchema"][
        "properties"
    ]["reports"]["items"]
    assert report_schema["propertyOrdering"][-1] == "patient_summary"


async def test_every_field_is_required_so_the_model_never_leaves_one_out() -> None:
    gemini = FakeGemini(_answer({"reports": [LAB_REPORT]}))

    await gemini.extractor().extract(FILE)

    schema = json.loads(gemini.requests[0].content)["generationConfig"]["responseSchema"]
    report = schema["properties"]["reports"]["items"]
    for obj in (
        report,
        report["properties"]["tests"]["items"],
        report["properties"]["medications"]["items"],
        report["properties"]["patient_summary"],
    ):
        assert sorted(obj["required"]) == sorted(obj["properties"])
        assert obj["propertyOrdering"] == list(obj["properties"])


async def test_a_runaway_field_fails_the_answer_so_the_worker_retries() -> None:
    runaway = {**LAB_REPORT["tests"][0], "unit": "g/dL" + "LetMeCheckTheSchema" * 20}
    gemini = FakeGemini(_answer({"reports": [{**LAB_REPORT, "tests": [runaway]}]}))

    with pytest.raises(GeminiFailed):
        await gemini.extractor().extract(FILE)


async def test_findings_come_only_from_lab_reports_and_prescriptions() -> None:
    discharge = {**PRESCRIPTION, "report_type": "discharge_summary", "tests": LAB_REPORT["tests"]}
    gemini = FakeGemini(_answer({"reports": [discharge]}))

    [report] = (await gemini.extractor().extract(FILE)).reports

    assert report.report_type == "discharge_summary"
    assert report.findings == ()
    assert report.patient_summary == PatientSummary(**SUMMARY)
