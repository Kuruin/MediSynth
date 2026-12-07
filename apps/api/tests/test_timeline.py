"""The Timeline (spec #23 stories 10 and 11, §7 Record): a Patient's Reports ordered by Report
date with their Findings, and the original file of any Upload."""

from collections.abc import AsyncGenerator
from dataclasses import replace
from typing import Any
from uuid import UUID

import httpx
import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import text

from medisynth.domain.extraction import ExtractionResult, PatientSummary
from medisynth.extraction import ExtractionInput, FixtureExtractor
from medisynth.worker.processing import Processor
from tests.harness import Actor, Harness
from tests.test_processing import FIXTURES, answer_key
from tests.test_uploads import declare, onboard_with_consent, upload_file


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    """A Patient with current Processing consent and no Uploads."""
    actor = await harness.create_user("timeline_patient")
    await onboard_with_consent(client, actor)
    yield actor
    await harness.delete_user(actor)


@pytest.fixture
async def processor(harness: Harness) -> AsyncGenerator[Processor]:
    async with harness.processor(FixtureExtractor(FIXTURES)) as p:
        yield p


async def processed(
    client: AsyncClient, patient: Actor, processor: Processor, name: str
) -> dict[str, Any]:
    """Upload a committed sample and process it with the fixture extractor."""
    mime = "image/jpeg" if name.endswith(".jpg") else "application/pdf"
    upload = await upload_file(client, patient, (FIXTURES / name).read_bytes(), mime)
    await processor.process(UUID(upload["id"]))
    return upload


async def test_the_timeline_lists_reports_newest_report_date_first(
    client: AsyncClient, patient: Actor, processor: Processor
) -> None:
    s001 = await processed(client, patient, processor, "S001.pdf")  # lab report, 19 Feb 2025
    s018 = await processed(client, patient, processor, "S018.pdf")  # 2 labs + a prescription
    s023 = await processed(client, patient, processor, "S023.pdf")  # discharge, 29 Aug 2025

    got = await client.get("/timeline", headers=patient.headers)

    assert got.status_code == 200, got.text
    reports = got.json()["reports"]
    assert [(r["upload_id"], r["report_type"], r["report_date"]) for r in reports] == [
        (s018["id"], "prescription", "2026-02-14"),
        (s018["id"], "lab_report", "2026-02-10"),
        (s018["id"], "lab_report", "2026-02-10"),
        (s023["id"], "discharge_summary", "2025-08-29"),
        (s001["id"], "lab_report", "2025-02-19"),
    ]
    # Reports on the same date keep their order in the Upload.
    assert reports[1]["findings"][0]["test_as_printed"] == "Haemoglobin (Hb)"
    assert reports[2]["findings"][0]["test_as_printed"] == "Urea"


async def test_findings_are_shown_as_printed(
    client: AsyncClient, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")  # a lab report
    await processed(client, patient, processor, "S015.pdf")  # a prescription
    expected = {**_by_type(answer_key("S001")), **_by_type(answer_key("S015"))}

    got = (await client.get("/timeline", headers=patient.headers)).json()

    for report in got["reports"]:
        key = expected[report["report_type"]]
        tests = [f for f in report["findings"] if f["kind"] == "test"]
        medications = [f for f in report["findings"] if f["kind"] == "medication"]
        assert [_test_fields(f) for f in tests] == [_test_fields(f) for f in key["findings"]]
        assert [_medication_fields(f) for f in medications] == [
            _medication_fields(m) for m in key["medications"]
        ]
    lab = next(r for r in got["reports"] if r["report_type"] == "lab_report")
    tg = next(f for f in lab["findings"] if f["test_as_printed"] == "TG")
    assert (tg["value_as_printed"], tg["unit"], tg["range_as_printed"], tg["abnormal"]) == (
        "179",
        "mg/dL",
        "Normal: < 150",
        True,
    )
    hdl = next(f for f in lab["findings"] if f["test_as_printed"] == "Cholesterol - HDL")
    assert hdl["abnormal"] is False


async def test_deleted_findings_are_left_out(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")
    await harness.admin_execute(
        "update public.findings set deleted_at = now()"
        " where patient_id = :p and test_as_printed = 'TG'",
        {"p": UUID(patient.user_id)},
    )

    got = (await client.get("/timeline", headers=patient.headers)).json()

    names = [f["test_as_printed"] for f in got["reports"][0]["findings"]]
    assert len(names) == 4
    assert "TG" not in names


async def test_another_patients_reports_never_appear(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")
    other = await harness.create_user("timeline_other")
    try:
        await onboard_with_consent(client, other)

        got = await client.get("/timeline", headers=other.headers)

        assert got.json() == {"reports": []}
    finally:
        await harness.delete_user(other)


def _by_type(reports: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {r["report_type"]: r for r in reports}


def _test_fields(f: dict[str, Any]) -> tuple[Any, ...]:
    return (
        f["test_as_printed"],
        f["value_as_printed"],
        f["unit"],
        f["range_as_printed"],
        f["flagged_on_report"],
        f["abnormal_vs_range"],
        f["catalogue_test"],
    )


def _medication_fields(f: dict[str, Any]) -> tuple[Any, ...]:
    return (f["name_as_printed"], f["dose"], f["frequency"], f["duration"], f["instructions"])


async def test_viewing_the_timeline_is_logged_as_a_record_view(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    got = await client.get("/timeline", headers={**patient.headers, "User-Agent": "timeline-test"})

    assert got.json() == {"reports": []}
    async with harness.session_as(patient) as session:
        log = (
            await session.execute(
                text(
                    "select actor_type, actor_id::text, target_type, target_id::text, user_agent"
                    " from public.access_log where action = 'record.view'"
                )
            )
        ).all()
    assert [tuple(row) for row in log] == [
        ("patient", patient.user_id, "record", patient.user_id, "timeline-test")
    ]


@pytest.mark.parametrize(
    ("name", "mime_type"), [("S001.pdf", "application/pdf"), ("S009.jpg", "image/jpeg")]
)
async def test_the_original_file_opens_in_the_browser(
    client: AsyncClient, patient: Actor, name: str, mime_type: str
) -> None:
    original = (FIXTURES / name).read_bytes()
    upload = await upload_file(client, patient, original, mime_type)

    got = await client.get(f"/uploads/{upload['id']}/file-url", headers=patient.headers)

    assert got.status_code == 200, got.text
    body = got.json()
    assert (body["mime_type"], body["expires_in"]) == (mime_type, 300)
    async with httpx.AsyncClient() as browser:
        opened = await browser.get(body["url"])
    assert opened.status_code == 200
    assert opened.content == original
    assert opened.headers["content-type"] == mime_type
    # Shown inline, not downloaded as an attachment.
    assert "attachment" not in opened.headers.get("content-disposition", "")


async def test_the_file_url_expires_after_five_minutes(client: AsyncClient, patient: Actor) -> None:
    upload = await upload_file(client, patient, (FIXTURES / "S001.pdf").read_bytes())

    got = await client.get(f"/uploads/{upload['id']}/file-url", headers=patient.headers)

    token = httpx.URL(got.json()["url"]).params["token"]
    claims = jwt.decode(token, options={"verify_signature": False})
    assert claims["exp"] - claims["iat"] == 300


async def test_opening_a_file_is_logged_as_a_file_view(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, (FIXTURES / "S001.pdf").read_bytes())

    await client.get(
        f"/uploads/{upload['id']}/file-url",
        headers={**patient.headers, "User-Agent": "file-view-test"},
    )

    async with harness.session_as(patient) as session:
        log = (
            await session.execute(
                text(
                    "select actor_type, actor_id::text, target_type, target_id::text, user_agent"
                    " from public.access_log where action = 'file.view'"
                )
            )
        ).all()
    assert [tuple(row) for row in log] == [
        ("patient", patient.user_id, "upload", upload["id"], "file-view-test")
    ]


async def test_another_patients_file_is_not_found_and_not_logged(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, (FIXTURES / "S001.pdf").read_bytes())
    other = await harness.create_user("timeline_snoop")
    try:
        await onboard_with_consent(client, other)

        got = await client.get(f"/uploads/{upload['id']}/file-url", headers=other.headers)

        assert got.status_code == 404
        async with harness.session_as(other) as session:
            logged = await session.scalar(
                text("select count(*) from public.access_log where action = 'file.view'")
            )
        assert logged == 0
    finally:
        await harness.delete_user(other)


async def test_a_file_that_never_arrived_is_not_found(client: AsyncClient, patient: Actor) -> None:
    created = await client.post(
        "/uploads", json=declare(b"%PDF-1.4 never sent"), headers=patient.headers
    )

    got = await client.get(
        f"/uploads/{created.json()['upload']['id']}/file-url", headers=patient.headers
    )

    assert got.status_code == 404


class Summarising:
    """The fixture extractor, plus a Patient summary on every Report (as Gemini writes one)."""

    def __init__(self) -> None:
        self._fixtures = FixtureExtractor(FIXTURES)

    async def extract(self, file: ExtractionInput) -> ExtractionResult:
        result = await self._fixtures.extract(file)
        return ExtractionResult(
            reports=tuple(replace(r, patient_summary=SUMMARY) for r in result.reports)
        )


SUMMARY = PatientSummary(
    en="Your triglycerides are above the printed range.",
    hi="आपके ट्राइग्लिसराइड छपी हुई सीमा से ऊपर हैं।",
    mr="तुमचे ट्रायग्लिसराइड छापलेल्या मर्यादेपेक्षा जास्त आहेत.",
)


async def test_each_report_shows_its_patient_summary_in_three_languages(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    async with harness.processor(Summarising()) as summarising:
        await processed(client, patient, summarising, "S001.pdf")

    got = await client.get("/timeline", headers=patient.headers)

    [report] = got.json()["reports"]
    assert report["patient_summary"] == {"en": SUMMARY.en, "hi": SUMMARY.hi, "mr": SUMMARY.mr}


async def test_a_report_without_a_summary_shows_none(
    client: AsyncClient, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")

    got = await client.get("/timeline", headers=patient.headers)

    [report] = got.json()["reports"]
    assert report["patient_summary"] is None
