"""RLS on ``reports`` and ``findings`` (spec #23 §6.6): a Patient reads only their own and
writes none; Doctors (no Access grant yet) and ``anon`` read nothing. Only the worker writes."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.extraction import FixtureExtractor
from tests.harness import ANON, Actor, Actors, Harness
from tests.test_processing import FIXTURES
from tests.test_uploads import onboard_with_consent, upload_file


@dataclass(frozen=True)
class Processed:
    actor: Actor
    upload_id: str


@dataclass(frozen=True)
class TwoPatients:
    a: Processed
    b: Processed


@pytest.fixture
async def patients(harness: Harness, client: AsyncClient) -> AsyncGenerator[TwoPatients]:
    """Two Patients, each with one processed Upload that has Reports and Findings."""
    made: list[Processed] = []
    try:
        async with harness.processor(FixtureExtractor(FIXTURES)) as processor:
            for name, sample in (
                ("reports_patient_a", "S001.pdf"),
                ("reports_patient_b", "S015.pdf"),
            ):
                actor = await harness.create_user(name)
                made.append(Processed(actor, ""))
                await onboard_with_consent(client, actor)
                upload = await upload_file(client, actor, (FIXTURES / sample).read_bytes())
                await processor.process(UUID(upload["id"]))
                made[-1] = Processed(actor, upload["id"])
        yield TwoPatients(a=made[0], b=made[1])
    finally:
        for p in made:
            await harness.delete_user(p.actor)


async def _upload_ids(harness: Harness, actor: Actor, table: str) -> set[str]:
    query = {
        "reports": "select upload_id::text from public.reports",
        "findings": "select r.upload_id::text from public.findings f"
        " join public.reports r on r.id = f.report_id",
    }[table]
    async with harness.session_as(actor) as s:
        return set((await s.execute(text(query))).scalars().all())


async def _count(harness: Harness, actor: Actor, table: str) -> int:
    async with harness.session_as(actor) as s:
        return int(await s.scalar(text(f"select count(*) from public.{table}")) or 0)  # noqa: S608


@pytest.mark.parametrize("table", ["reports", "findings"])
async def test_a_patient_sees_only_their_own(
    harness: Harness, patients: TwoPatients, table: str
) -> None:
    assert await _upload_ids(harness, patients.a.actor, table) == {patients.a.upload_id}
    assert await _upload_ids(harness, patients.b.actor, table) == {patients.b.upload_id}


@pytest.mark.parametrize("table", ["reports", "findings"])
async def test_a_doctor_without_a_grant_sees_none(
    harness: Harness, actors: Actors, patients: TwoPatients, table: str
) -> None:
    assert await _count(harness, actors.doctor, table) == 0


@pytest.mark.parametrize("table", ["reports", "findings"])
async def test_anon_reads_nothing(harness: Harness, patients: TwoPatients, table: str) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        await _count(harness, ANON, table)


async def test_a_patient_cannot_create_reports_or_findings(
    harness: Harness, patients: TwoPatients
) -> None:
    a = patients.a
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(a.actor) as s:
            await s.execute(
                text(
                    "insert into public.reports (upload_id, patient_id, position, report_type)"
                    " values (:upload, :patient, 9, 'other')"
                ),
                {"upload": a.upload_id, "patient": a.actor.user_id},
            )
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(a.actor) as s:
            report = await s.scalar(text("select id from public.reports limit 1"))
            await s.execute(
                text(
                    "insert into public.findings (report_id, patient_id, position, kind,"
                    " test_as_printed, value_as_printed) values (:report, :patient, 99, 'test',"
                    " 'Hb', '1')"
                ),
                {"report": report, "patient": a.actor.user_id},
            )


@pytest.mark.parametrize(
    "statement",
    [
        "update public.reports set report_type = 'other'",
        "delete from public.reports",
        "update public.findings set value_as_printed = '0'",
        "delete from public.findings",
    ],
)
async def test_a_patient_cannot_change_or_delete_them_directly(
    harness: Harness, patients: TwoPatients, statement: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a.actor) as s:
            await s.execute(text(statement))


async def test_a_patient_cannot_set_an_uploads_status(
    harness: Harness, patients: TwoPatients
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a.actor) as s:
            await s.execute(
                text("update public.uploads set status = 'processed' where id = :id"),
                {"id": patients.a.upload_id},
            )


async def test_a_user_cannot_queue_jobs_or_read_the_queue(
    harness: Harness, patients: TwoPatients
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a.actor) as s:
            await s.execute(
                text("select public.queue_process_upload(:id)"), {"id": patients.a.upload_id}
            )
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a.actor) as s:
            await s.execute(
                text("select public.queue_delete_upload(:id)"), {"id": patients.a.upload_id}
            )
    for actor in (patients.a.actor, ANON):
        with pytest.raises(DBAPIError, match="permission denied"):
            async with harness.session_as(actor) as s:
                await s.execute(text("select count(*) from procrastinate.procrastinate_jobs"))


@pytest.mark.parametrize(
    "statement",
    [
        "select count(*) from public.patients",
        "select count(*) from public.access_log",
        "update public.uploads set sha256 = repeat('0', 64)",
    ],
)
async def test_the_worker_touches_nothing_beyond_its_jobs(
    harness: Harness, patients: TwoPatients, statement: str
) -> None:
    async with harness.processor(FixtureExtractor(FIXTURES)) as processor:
        with pytest.raises(DBAPIError, match="permission denied"):
            async with processor.db.as_worker() as s:
                await s.execute(text(statement))


async def test_a_report_cannot_belong_to_another_patient_than_its_upload(
    harness: Harness, patients: TwoPatients
) -> None:
    async with harness.processor(FixtureExtractor(FIXTURES)) as processor:
        with pytest.raises(DBAPIError, match="reports_upload_fkey"):
            async with processor.db.as_worker() as s:
                await s.execute(
                    text(
                        "insert into public.reports (upload_id, patient_id, position, report_type)"
                        " values (:upload, :patient, 9, 'other')"
                    ),
                    {"upload": patients.a.upload_id, "patient": patients.b.actor.user_id},
                )
