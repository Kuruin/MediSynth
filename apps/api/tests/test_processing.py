"""Processing an Upload (spec #23 §8, story 9): completing an Upload queues a ``process_upload``
job; the worker turns the file into Reports and Findings, or marks the Upload ``failed``."""

import hashlib
import json
import logging
from collections.abc import AsyncGenerator
from io import BytesIO
from pathlib import Path
from typing import Any, cast
from uuid import UUID, uuid4

import httpx
import pikepdf
import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.domain.extraction import UNRECOGNISED, ExtractedReport, ExtractionResult
from medisynth.extraction import ExtractionInput, FixtureExtractor
from medisynth.worker import run_worker
from medisynth.worker.processing import ProcessingFailed, Processor
from tests.harness import ANON, Actor, Harness
from tests.test_uploads import PDF, declare, onboard_with_consent, put_file, upload_file

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "synthetic-reports"


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    """A Patient with current Processing consent and no Uploads."""
    actor = await harness.create_user("processing_patient")
    await onboard_with_consent(client, actor)
    yield actor
    await harness.delete_user(actor)


@pytest.fixture
async def processor(harness: Harness) -> AsyncGenerator[Processor]:
    """The worker's processing step, as the worker role, with the foundation's extractor."""
    async with harness.processor(FixtureExtractor(FIXTURES)) as p:
        yield p


async def jobs_for(harness: Harness, upload_id: str) -> list[tuple[str, dict[str, Any]]]:
    """The queued jobs that name this Upload: (task name, args)."""
    async with harness.admin_engine.connect() as conn:
        rows = await conn.execute(
            text(
                "select task_name, args from procrastinate.procrastinate_jobs"
                " where args->>'upload_id' = :id order by id"
            ),
            {"id": upload_id},
        )
        return [(row.task_name, row.args) for row in rows]


async def test_completing_an_upload_queues_one_job_holding_only_its_id(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)

    assert await jobs_for(harness, upload["id"]) == [
        ("process_upload", {"upload_id": upload["id"]})
    ]


async def test_the_job_is_queued_in_the_same_transaction_as_completing(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    created = await client.post("/uploads", json=declare(PDF), headers=patient.headers)
    stored = await put_file(created.json()["signed_upload"], PDF, "application/pdf")
    assert stored.status_code == 200, stored.text
    upload_id = created.json()["upload"]["id"]

    class Abort(Exception):
        pass

    assert patient.claims is not None
    with pytest.raises(Abort):
        async with harness.api_db.as_user(patient.claims) as session:
            status = await session.scalar(
                text("select public.complete_upload(:id)"), {"id": upload_id}
            )
            assert status == "queued"
            raise Abort

    assert await jobs_for(harness, upload_id) == []
    got = await client.get(f"/uploads/{upload_id}", headers=patient.headers)
    assert got.json()["status"] == "awaiting_file"


async def test_completing_twice_queues_only_one_job(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)

    again = await client.post(f"/uploads/{upload['id']}/complete", headers=patient.headers)

    assert again.status_code == 200
    assert len(await jobs_for(harness, upload["id"])) == 1


def answer_key(name: str) -> list[dict[str, Any]]:
    """The Reports a committed answer key lists, in the shape ``record_of`` returns."""
    key = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    return [
        {
            "report_type": r["report_type"],
            "report_date": r["report_date"],
            "pages": r["pages"],
            "patient_name_as_printed": r["patient_as_printed"]["name"],
            "findings": [
                {
                    "test_as_printed": f["test_as_printed"],
                    "value_as_printed": f["value"],
                    "unit": f["unit"],
                    "range_as_printed": f["range_as_printed"],
                    "flagged_on_report": f["flagged_on_report"],
                    "catalogue_test": f["catalogue_test"],
                    "abnormal_vs_range": f["abnormal_vs_range"],
                }
                for f in r["findings"]
            ],
            "medications": [
                {
                    "name_as_printed": m["name_as_printed"],
                    "dose": m["dose"],
                    "frequency": m["frequency"],
                    "duration": m["duration"],
                    "instructions": m["instructions"] or None,
                }
                for m in r["medications"]
            ],
        }
        for r in key["reports"]
    ]


async def record_of(harness: Harness, actor: Actor, upload_id: str) -> list[dict[str, Any]]:
    """The Upload's Reports and Findings as the Patient sees them (RLS on), in printed order."""
    async with harness.session_as(actor) as s:
        reports = (
            await s.execute(
                text(
                    "select id, report_type, report_date, pages, patient_name_as_printed"
                    " from public.reports where upload_id = :id order by position"
                ),
                {"id": upload_id},
            )
        ).all()
        out: list[dict[str, Any]] = []
        for r in reports:
            findings = (
                await s.execute(
                    text("select * from public.findings where report_id = :id order by position"),
                    {"id": r.id},
                )
            ).all()
            out.append(
                {
                    "report_type": r.report_type,
                    "report_date": None if r.report_date is None else r.report_date.isoformat(),
                    "pages": r.pages,
                    "patient_name_as_printed": r.patient_name_as_printed,
                    "findings": [
                        {
                            "test_as_printed": f.test_as_printed,
                            "value_as_printed": f.value_as_printed,
                            "unit": f.unit,
                            "range_as_printed": f.range_as_printed,
                            "flagged_on_report": f.flagged_on_report,
                            "catalogue_test": f.catalogue_test,
                            "abnormal_vs_range": f.abnormal_vs_range,
                        }
                        for f in findings
                        if f.kind == "test"
                    ],
                    "medications": [
                        {
                            "name_as_printed": f.name_as_printed,
                            "dose": f.dose,
                            "frequency": f.frequency,
                            "duration": f.duration,
                            "instructions": f.instructions,
                        }
                        for f in findings
                        if f.kind == "medication"
                    ],
                }
            )
        return out


async def status_of(client: AsyncClient, actor: Actor, upload_id: str) -> dict[str, Any]:
    got = await client.get(f"/uploads/{upload_id}", headers=actor.headers)
    assert got.status_code == 200
    return got.json()


@pytest.mark.parametrize(
    ("name", "mime_type"),
    [
        ("S001.pdf", "application/pdf"),  # a digital lab report
        ("S009.jpg", "image/jpeg"),  # a phone photo of a lab report
        ("S015.pdf", "application/pdf"),  # a printed prescription
        ("S018.pdf", "application/pdf"),  # two lab reports and a prescription in one Upload
        ("S023.pdf", "application/pdf"),  # a discharge summary: no Findings
    ],
)
async def test_a_fixture_file_becomes_the_reports_and_findings_in_its_answer_key(
    client: AsyncClient,
    harness: Harness,
    patient: Actor,
    processor: Processor,
    name: str,
    mime_type: str,
) -> None:
    upload = await upload_file(client, patient, (FIXTURES / name).read_bytes(), mime_type)

    await processor.process(UUID(upload["id"]))

    got = await status_of(client, patient, upload["id"])
    assert got["status"] == "processed"
    assert got["processed_at"] is not None
    assert got["error"] is None
    assert await record_of(harness, patient, upload["id"]) == answer_key(name.split(".")[0])


def blank_pdf(**info: str) -> bytes:
    """A valid one-page PDF that is no committed sample, with document info if given."""
    pdf = pikepdf.new()
    pdf.add_blank_page()
    for key, value in info.items():
        pdf.docinfo[f"/{key}"] = value
    out = BytesIO()
    pdf.save(out)
    return out.getvalue()


async def test_an_unknown_file_becomes_one_other_report_with_no_findings(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    upload = await upload_file(client, patient, blank_pdf(Title="unknown"))

    await processor.process(UUID(upload["id"]))

    assert (await status_of(client, patient, upload["id"]))["status"] == "processed"
    assert await record_of(harness, patient, upload["id"]) == [
        {
            "report_type": "other",
            "report_date": None,
            "pages": [],
            "patient_name_as_printed": None,
            "findings": [],
            "medications": [],
        }
    ]


class Recording:
    """An extractor that remembers what it was given and finds nothing."""

    def __init__(self) -> None:
        self.seen: list[ExtractionInput] = []

    async def extract(self, file: ExtractionInput) -> ExtractionResult:
        self.seen.append(file)
        return UNRECOGNISED


def photo_with_exif() -> bytes:
    """A JPEG as a phone saves it: camera make, GPS position and a capture time in EXIF."""
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"  # Make
    exif[0x0132] = "2026:11:03 09:30:00"  # DateTime
    exif[0x8825] = {1: "N", 2: (18.0, 31.0, 12.0), 3: "E", 4: (73.0, 51.0, 24.0)}  # GPS
    out = BytesIO()
    Image.new("RGB", (64, 48), "white").save(out, "JPEG", exif=exif, comment=b"Ravi's report")
    return out.getvalue()


async def test_file_metadata_is_stripped_before_extraction(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    photo = photo_with_exif()
    pdf = blank_pdf(Author="Ravi Kulkarni", Producer="ScannerApp")
    photo_upload = await upload_file(client, patient, photo, "image/jpeg")
    pdf_upload = await upload_file(client, patient, pdf)
    recording = Recording()

    async with harness.processor(recording) as p:
        await p.process(UUID(photo_upload["id"]))
        await p.process(UUID(pdf_upload["id"]))

    seen_photo, seen_pdf = recording.seen
    with Image.open(BytesIO(seen_photo.content)) as image:
        assert image.format == "JPEG"
        assert image.size == (64, 48)
        assert not image.getexif()
        assert "comment" not in image.info
    assert b"PhoneMaker" not in seen_photo.content
    with pikepdf.open(BytesIO(seen_pdf.content)) as stripped:
        assert len(stripped.pages) == 1
        assert "/Info" not in stripped.trailer
        assert "/Metadata" not in stripped.Root
    assert b"Ravi Kulkarni" not in seen_pdf.content
    # The extractor still learns which file it was, by the hash the Patient uploaded.
    assert seen_photo.sha256 == hashlib.sha256(photo).hexdigest()
    assert seen_pdf.mime_type == "application/pdf"


class Returning:
    """An extractor that returns a fixed result."""

    def __init__(self, result: ExtractionResult) -> None:
        self.result = result

    async def extract(self, file: ExtractionInput) -> ExtractionResult:
        return self.result


async def test_rerunning_the_job_replaces_the_uploads_reports_and_findings(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    upload = await upload_file(client, patient, (FIXTURES / "S018.pdf").read_bytes())
    await processor.process(UUID(upload["id"]))

    await processor.process(UUID(upload["id"]))

    assert await record_of(harness, patient, upload["id"]) == answer_key("S018")

    async with harness.processor(Returning(UNRECOGNISED)) as other:
        await other.process(UUID(upload["id"]))

    assert [r["report_type"] for r in await record_of(harness, patient, upload["id"])] == ["other"]


async def test_a_rerun_that_fails_while_saving_keeps_the_previous_reports(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    upload = await upload_file(client, patient, (FIXTURES / "S018.pdf").read_bytes())
    await processor.process(UUID(upload["id"]))
    # The second Report breaks a check constraint, after the first was already written.
    broken = ExtractionResult(
        reports=(
            ExtractedReport(report_type="other"),
            ExtractedReport(report_type=cast(Any, "not_a_type")),
        )
    )

    async with harness.processor(Returning(broken)) as failing:
        with pytest.raises(ProcessingFailed):
            await failing.process(UUID(upload["id"]))

    assert await record_of(harness, patient, upload["id"]) == answer_key("S018")
    got = await status_of(client, patient, upload["id"])
    assert (got["status"], got["error"]) == ("failed", "internal_error")


class Exploding:
    """An extractor that fails with patient content in its message."""

    async def extract(self, file: ExtractionInput) -> ExtractionResult:
        raise RuntimeError("could not parse Haemoglobin 11.2 for Ravi Kulkarni")


async def test_an_extraction_error_fails_the_upload_with_a_safe_code(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, blank_pdf())

    async with harness.processor(Exploding()) as p:
        with pytest.raises(ProcessingFailed):
            await p.process(UUID(upload["id"]))

    got = await status_of(client, patient, upload["id"])
    assert (got["status"], got["error"]) == ("failed", "extraction_failed")
    assert await record_of(harness, patient, upload["id"]) == []


async def test_while_the_job_will_retry_the_upload_waits_in_the_queue(
    client: AsyncClient, patient: Actor, harness: Harness
) -> None:
    upload = await upload_file(client, patient, blank_pdf())

    async with harness.processor(Exploding()) as p:
        with pytest.raises(ProcessingFailed):
            await p.process(UUID(upload["id"]), final_attempt=False)

    got = await status_of(client, patient, upload["id"])
    assert (got["status"], got["error"]) == ("queued", "extraction_failed")


async def test_a_file_that_is_not_what_it_claims_fails_as_unreadable(
    client: AsyncClient, patient: Actor, processor: Processor
) -> None:
    upload = await upload_file(client, patient, PDF)  # declared a PDF, but not a valid one

    with pytest.raises(ProcessingFailed):
        await processor.process(UUID(upload["id"]))

    got = await status_of(client, patient, upload["id"])
    assert (got["status"], got["error"]) == ("failed", "file_unreadable")


async def test_a_file_missing_from_storage_fails_as_missing(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    upload = await upload_file(client, patient, blank_pdf())
    key = harness.supabase.secret_key
    async with httpx.AsyncClient() as storage:
        removed = await storage.request(
            "DELETE",
            f"{harness.supabase.api_url}/storage/v1/object/uploads",
            headers={"Authorization": f"Bearer {key}", "apikey": key},
            json={"prefixes": [f"{patient.user_id}/{upload['id']}"]},
        )
    assert removed.status_code == 200, removed.text

    with pytest.raises(ProcessingFailed):
        await processor.process(UUID(upload["id"]))

    got = await status_of(client, patient, upload["id"])
    assert (got["status"], got["error"]) == ("failed", "file_missing")


async def swapped_upload(client: AsyncClient, actor: Actor) -> dict[str, Any]:
    """A completed Upload whose stored file is not the one its ``sha256`` was declared for."""
    declared, sent = blank_pdf(Title="declared"), blank_pdf(Title="sent instead")
    created = await client.post("/uploads", json=declare(declared), headers=actor.headers)
    assert created.status_code == 201, created.text
    stored = await put_file(created.json()["signed_upload"], sent, "application/pdf")
    assert stored.status_code == 200, stored.text
    upload_id = created.json()["upload"]["id"]
    completed = await client.post(f"/uploads/{upload_id}/complete", headers=actor.headers)
    assert completed.status_code == 200, completed.text
    return completed.json()


async def test_a_file_that_does_not_match_its_hash_fails_without_extraction(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await swapped_upload(client, patient)
    extractor = Recording()

    async with harness.processor(extractor) as p:
        with pytest.raises(ProcessingFailed):
            # Retries can't change the stored file: it fails at once, even with attempts left.
            await p.process(UUID(upload["id"]), final_attempt=False)

    assert extractor.seen == []
    got = await status_of(client, patient, upload["id"])
    assert (got["status"], got["error"]) == ("failed", "hash_mismatch")
    assert await record_of(harness, patient, upload["id"]) == []


async def test_a_hash_mismatch_is_not_retried_by_the_queue(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await swapped_upload(client, patient)

    await run_worker(harness.worker_settings(), extractor=Recording())

    assert (await job_state(harness, upload["id"]))[:2] == ("failed", 1)
    got = await status_of(client, patient, upload["id"])
    assert (got["status"], got["error"]) == ("failed", "hash_mismatch")


async def test_a_job_for_a_deleted_upload_does_nothing(processor: Processor) -> None:
    await processor.process(uuid4())


# ------------------------------------------------------------------------------------ retry


async def job_state(harness: Harness, upload_id: str) -> tuple[str, int, float]:
    """The Upload's latest job: (status, attempts, seconds until it is due)."""
    async with harness.admin_engine.connect() as conn:
        row = (
            await conn.execute(
                text(
                    "select status::text, attempts,"
                    " coalesce(extract(epoch from scheduled_at - now()), 0)::float as due_in"
                    " from procrastinate.procrastinate_jobs"
                    " where args->>'upload_id' = :id order by id desc limit 1"
                ),
                {"id": upload_id},
            )
        ).one()
        return row.status, row.attempts, row.due_in


async def make_due(harness: Harness, upload_id: str) -> None:
    """Skip the backoff wait of the Upload's waiting job."""
    await harness.admin_execute(
        "update procrastinate.procrastinate_jobs set scheduled_at = now()"
        " where args->>'upload_id' = :id and status = 'todo'",
        {"id": upload_id},
    )


async def failed_upload(client: AsyncClient, harness: Harness, actor: Actor) -> dict[str, Any]:
    """An Upload whose job failed every attempt."""
    upload = await upload_file(client, actor, blank_pdf())
    for _ in range(4):
        await run_worker(harness.worker_settings(), extractor=Exploding())
        await make_due(harness, upload["id"])
    assert (await status_of(client, actor, upload["id"]))["status"] == "failed"
    return upload


async def test_retrying_a_failed_upload_queues_it_again(
    client: AsyncClient, harness: Harness, patient: Actor, processor: Processor
) -> None:
    upload = await failed_upload(client, harness, patient)

    retried = await client.post(f"/uploads/{upload['id']}/retry", headers=patient.headers)

    assert retried.status_code == 200
    assert (retried.json()["status"], retried.json()["error"]) == ("queued", None)
    assert len(await jobs_for(harness, upload["id"])) == 2
    await run_worker(harness.worker_settings(), extractor=FixtureExtractor(FIXTURES))
    assert (await status_of(client, patient, upload["id"]))["status"] == "processed"


async def test_only_a_failed_upload_can_be_retried(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, blank_pdf())

    retried = await client.post(f"/uploads/{upload['id']}/retry", headers=patient.headers)

    assert retried.status_code == 409
    assert retried.json()["type"] == "https://medisynth.app/problems/upload-not-failed"
    assert len(await jobs_for(harness, upload["id"])) == 1


async def test_another_patients_upload_cannot_be_retried(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await failed_upload(client, harness, patient)
    other = await harness.create_user("other_patient")
    try:
        await onboard_with_consent(client, other)

        retried = await client.post(f"/uploads/{upload['id']}/retry", headers=other.headers)
    finally:
        await harness.delete_user(other)

    assert retried.status_code == 404
    assert (await status_of(client, patient, upload["id"]))["status"] == "failed"


async def test_anon_cannot_retry_an_upload(
    harness: Harness, client: AsyncClient, patient: Actor
) -> None:
    upload = await failed_upload(client, harness, patient)

    assert (await client.post(f"/uploads/{upload['id']}/retry")).status_code == 401
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(ANON) as s:
            await s.execute(text("select public.retry_upload(:id)"), {"id": upload["id"]})


# ------------------------------------------------------------------- through the real queue


async def test_the_worker_processes_a_completed_upload(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, (FIXTURES / "S015.pdf").read_bytes())

    await run_worker(harness.worker_settings(), extractor=FixtureExtractor(FIXTURES))

    assert (await status_of(client, patient, upload["id"]))["status"] == "processed"
    assert await record_of(harness, patient, upload["id"]) == answer_key("S015")
    assert (await job_state(harness, upload["id"]))[0] == "succeeded"


async def test_a_failing_job_retries_three_times_with_growing_waits_then_fails(
    client: AsyncClient, harness: Harness, patient: Actor, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    upload = await upload_file(client, patient, blank_pdf())
    settings = harness.worker_settings()

    waits: list[float] = []
    for attempt in range(1, 4):
        await run_worker(settings, extractor=Exploding())
        status, attempts, due_in = await job_state(harness, upload["id"])
        assert (status, attempts) == ("todo", attempt)
        got = await status_of(client, patient, upload["id"])
        assert (got["status"], got["error"]) == ("queued", "extraction_failed")
        waits.append(due_in)
        await make_due(harness, upload["id"])

    await run_worker(settings, extractor=Exploding())

    assert waits[0] > 1 and waits[0] < waits[1] < waits[2]
    # The worker's and the queue's logs never quote the failure's patient content.
    assert "Ravi" not in caplog.text
    assert "extraction_failed" in caplog.text
    # The first attempt plus 3 retries.
    assert (await job_state(harness, upload["id"]))[:2] == ("failed", 4)
    got = await status_of(client, patient, upload["id"])
    assert (got["status"], got["error"]) == ("failed", "extraction_failed")
