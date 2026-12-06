"""Deleting an Upload (spec #23 story 14, §8): ``DELETE /uploads/{id}`` queues a
``delete_upload`` job; the job logs ``upload.delete``, removes the Storage object, then deletes
the Upload's rows (its Reports and Findings cascade). Only the Access log row is left."""

from collections.abc import AsyncGenerator
from uuid import UUID

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.extraction import FixtureExtractor
from medisynth.worker import run_worker
from medisynth.worker.deletion import DeletionFailed
from tests.harness import ANON, Actor, Harness
from tests.test_processing import FIXTURES, Exploding, blank_pdf, jobs_for, status_of
from tests.test_uploads import PDF, declare, onboard_with_consent, upload_file


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    """A Patient with current Processing consent and no Uploads."""
    actor = await harness.create_user("delete_upload_patient")
    await onboard_with_consent(client, actor)
    yield actor
    await harness.delete_user(actor)


async def _remaining(harness: Harness, upload_id: str) -> dict[str, int]:
    """What is left of an Upload, counted as ``postgres`` (past RLS)."""
    async with harness.admin_engine.connect() as conn:
        row = (
            await conn.execute(
                text(
                    "select"
                    " (select count(*) from public.uploads where id = :id) as uploads,"
                    " (select count(*) from public.reports where upload_id = :id) as reports,"
                    " (select count(*) from public.findings f join public.reports r"
                    "   on r.id = f.report_id where r.upload_id = :id) as findings,"
                    " (select count(*) from storage.objects where bucket_id = 'uploads'"
                    "   and name like '%/' || :key) as objects"
                ),
                {"id": UUID(upload_id), "key": upload_id},
            )
        ).one()
        return dict(row._mapping)


async def _gone(harness: Harness, upload_id: str) -> bool:
    return set((await _remaining(harness, upload_id)).values()) == {0}


async def _deletions_logged(client: AsyncClient, actor: Actor, upload_id: str) -> int:
    log = await client.get("/access-log", headers=actor.headers)
    assert log.status_code == 200
    return sum(
        1
        for e in log.json()["entries"]
        if (e["action"], e["target_id"]) == ("upload.delete", upload_id)
    )


async def test_deleting_an_upload_queues_the_job_and_hides_the_upload(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)

    deleted = await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)

    assert deleted.status_code == 202
    assert ("delete_upload", {"upload_id": upload["id"]}) in await jobs_for(harness, upload["id"])
    listed = await client.get("/uploads", headers=patient.headers)
    assert [u["id"] for u in listed.json()] == []
    got = await client.get(f"/uploads/{upload['id']}", headers=patient.headers)
    assert got.status_code == 404


async def test_after_the_job_the_file_and_everything_derived_from_it_are_gone(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, (FIXTURES / "S018.pdf").read_bytes())
    await run_worker(harness.worker_settings(), extractor=FixtureExtractor(FIXTURES))
    before = await _remaining(harness, upload["id"])
    assert before["reports"] > 0 and before["findings"] > 0 and before["objects"] == 1

    await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)
    await run_worker(harness.worker_settings(), extractor=FixtureExtractor(FIXTURES))

    assert await _remaining(harness, upload["id"]) == {
        "uploads": 0,
        "reports": 0,
        "findings": 0,
        "objects": 0,
    }
    assert await _deletions_logged(client, patient, upload["id"]) == 1


def _refusing_storage(request: httpx.Request) -> httpx.Response:
    return httpx.Response(503)


async def test_the_access_log_row_is_written_first_and_survives_a_failed_step(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)
    await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)

    async with harness.deleter(transport=httpx.MockTransport(_refusing_storage)) as failing:
        with pytest.raises(DeletionFailed):
            await failing.delete_upload(UUID(upload["id"]))

    assert await _deletions_logged(client, patient, upload["id"]) == 1
    left = await _remaining(harness, upload["id"])
    assert (left["uploads"], left["objects"]) == (1, 1)

    # The retry finishes the job without logging the deletion twice.
    async with harness.deleter() as deleter:
        await deleter.delete_upload(UUID(upload["id"]))

    assert await _deletions_logged(client, patient, upload["id"]) == 1
    assert await _gone(harness, upload["id"])


async def test_an_upload_being_deleted_leaves_the_timeline_and_its_file_cannot_be_opened(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    kept = await upload_file(client, patient, (FIXTURES / "S015.pdf").read_bytes())
    doomed = await upload_file(client, patient, (FIXTURES / "S018.pdf").read_bytes())
    await run_worker(harness.worker_settings(), extractor=FixtureExtractor(FIXTURES))
    before = (await client.get("/timeline", headers=patient.headers)).json()["reports"]
    assert {r["upload_id"] for r in before} == {kept["id"], doomed["id"]}
    opened = await client.get(f"/uploads/{doomed['id']}/file-url", headers=patient.headers)
    assert opened.status_code == 200

    await client.delete(f"/uploads/{doomed['id']}", headers=patient.headers)

    after = (await client.get("/timeline", headers=patient.headers)).json()["reports"]
    assert {r["upload_id"] for r in after} == {kept["id"]}
    refused = await client.get(f"/uploads/{doomed['id']}/file-url", headers=patient.headers)
    assert refused.status_code == 404


async def test_an_upload_still_awaiting_its_file_can_be_deleted(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    created = await client.post("/uploads", json=declare(PDF), headers=patient.headers)
    upload_id = created.json()["upload"]["id"]

    deleted = await client.delete(f"/uploads/{upload_id}", headers=patient.headers)
    assert deleted.status_code == 202
    async with harness.deleter() as deleter:
        await deleter.delete_upload(UUID(upload_id))

    assert await _gone(harness, upload_id)


async def test_deleting_twice_is_accepted_and_queues_one_job(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)

    first = await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)
    second = await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)

    assert (first.status_code, second.status_code) == (202, 202)
    jobs = [task for task, _ in await jobs_for(harness, upload["id"])]
    assert jobs.count("delete_upload") == 1


async def test_the_same_file_cannot_be_uploaded_again_while_it_is_being_deleted(
    client: AsyncClient, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)
    await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)

    again = await client.post("/uploads", json=declare(PDF), headers=patient.headers)

    assert again.status_code == 409
    assert again.json()["type"] == "https://medisynth.app/problems/upload-being-deleted"


async def test_a_deleted_file_can_be_uploaded_again_once_the_job_ran(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)
    await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)
    async with harness.deleter() as deleter:
        await deleter.delete_upload(UUID(upload["id"]))

    again = await client.post("/uploads", json=declare(PDF), headers=patient.headers)

    assert again.status_code == 201


async def test_a_job_for_an_upload_already_gone_does_nothing(harness: Harness) -> None:
    async with harness.deleter() as deleter:
        await deleter.delete_upload(UUID(int=0))


# --------------------------------------------------------------------- deletion vs processing


async def test_deleting_cancels_a_waiting_processing_job_so_the_deletion_runs_now(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, blank_pdf())
    # The first attempt fails: its retry waits in the queue behind a backoff.
    await run_worker(harness.worker_settings(), extractor=Exploding())

    await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)
    await run_worker(harness.worker_settings(), extractor=Exploding())

    assert await _gone(harness, upload["id"])


async def test_processing_never_touches_an_upload_being_deleted(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, (FIXTURES / "S015.pdf").read_bytes())
    await client.delete(f"/uploads/{upload['id']}", headers=patient.headers)

    async with harness.processor(FixtureExtractor(FIXTURES)) as processor:
        await processor.process(UUID(upload["id"]))

    left = await _remaining(harness, upload["id"])
    assert (left["uploads"], left["reports"]) == (1, 0)
    async with harness.admin_engine.connect() as conn:
        status = await conn.scalar(
            text("select status from public.uploads where id = :id"), {"id": UUID(upload["id"])}
        )
    assert status == "deleting"


# ------------------------------------------------------------------------------------- RLS


async def test_patient_b_cannot_delete_patient_as_upload(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)
    other = await harness.create_user("delete_upload_other")
    try:
        await onboard_with_consent(client, other)

        refused = await client.delete(f"/uploads/{upload['id']}", headers=other.headers)
        assert refused.status_code == 404
        async with harness.session_as(other) as s:
            requested = await s.scalar(
                text("select public.request_upload_deletion(:id)"), {"id": upload["id"]}
            )
        assert requested is None
        with pytest.raises(DBAPIError, match="permission denied"):
            async with harness.session_as(other) as s:
                await s.execute(
                    text("delete from public.uploads where id = :id"), {"id": upload["id"]}
                )
    finally:
        await harness.delete_user(other)

    assert (await status_of(client, patient, upload["id"]))["status"] == "queued"
    assert [task for task, _ in await jobs_for(harness, upload["id"])] == ["process_upload"]


async def test_a_patient_cannot_delete_rows_directly_even_their_own(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)

    for table in ("uploads", "reports", "findings"):
        with pytest.raises(DBAPIError, match="permission denied"):
            async with harness.session_as(patient) as s:
                await s.execute(text(f"delete from public.{table}"))  # noqa: S608
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patient) as s:
            await s.execute(text("select public.log_upload_deletion(:id)"), {"id": upload["id"]})

    assert (await status_of(client, patient, upload["id"]))["status"] == "queued"


async def test_anon_cannot_delete_an_upload(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)

    assert (await client.delete(f"/uploads/{upload['id']}")).status_code == 401
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(ANON) as s:
            await s.execute(
                text("select public.request_upload_deletion(:id)"), {"id": upload["id"]}
            )


async def test_the_worker_cannot_delete_an_upload_nobody_asked_to_delete(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    upload = await upload_file(client, patient, PDF)

    async with harness.deleter() as deleter:
        await deleter.delete_upload(UUID(upload["id"]))
        async with deleter.db.as_worker() as s:
            await s.execute(text("delete from public.uploads where id = :id"), {"id": upload["id"]})

    assert (await _remaining(harness, upload["id"]))["uploads"] == 1
    assert await _deletions_logged(client, patient, upload["id"]) == 0
