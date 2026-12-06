"""RLS for a Doctor reading a granted record (spec #23 §6.6; ticket #43): a Doctor selects the
Patient's name and Medical ID (``my_granted_patients()``), ``uploads``, ``reports`` and
``findings`` only while they hold an **active** Access grant from that Patient; with no grant,
an expired grant or a revoked one they see nothing. A Doctor never writes any
record table, grant or not.

Original files are not readable through Storage with the Doctor's own token even under a grant:
the API signs them with the secret key after checking the grant, so every view is logged."""

import re
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Literal
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.extraction import FixtureExtractor
from tests.harness import Actor, Harness
from tests.test_access_requests import DOCTOR_PROFILE
from tests.test_processing import FIXTURES
from tests.test_uploads import onboard_with_consent, upload_file

GrantState = Literal["none", "active", "expired", "revoked"]


@dataclass(frozen=True)
class Record:
    doctor: Actor
    patient: Actor
    upload_id: str
    other_patient: Actor
    other_upload_id: str


@pytest.fixture
async def record(harness: Harness, client: AsyncClient) -> AsyncGenerator[Record]:
    """A Doctor and two Patients, each Patient with one processed Upload; no grants yet."""
    names = ("drec_doctor", "drec_patient", "drec_other")
    actors = [await harness.create_user(n) for n in names]
    try:
        doctor, patient, other = actors
        assert (
            await client.post("/onboarding", json=DOCTOR_PROFILE, headers=doctor.headers)
        ).status_code == 201
        uploads: list[str] = []
        async with harness.processor(FixtureExtractor(FIXTURES)) as processor:
            for actor, sample in ((patient, "S001.pdf"), (other, "S015.pdf")):
                await onboard_with_consent(client, actor)
                upload = await upload_file(client, actor, (FIXTURES / sample).read_bytes())
                await processor.process(UUID(upload["id"]))
                uploads.append(upload["id"])
        yield Record(doctor, patient, uploads[0], other, uploads[1])
    finally:
        for actor in actors:
            await harness.delete_user(actor)


async def _grant(harness: Harness, patient: Actor, doctor: Actor, state: GrantState) -> None:
    """The Patient grants the Doctor access, then (as admin) it expires or is revoked."""
    if state == "none":
        return
    async with harness.session_as(patient) as session:
        grant_id = (
            await session.execute(
                text(
                    "insert into public.access_grants (patient_id, doctor_id, source, expires_at)"
                    " values (:p, :d, 'request', now() + interval '30 days') returning id"
                ),
                {"p": UUID(patient.user_id), "d": UUID(doctor.user_id)},
            )
        ).scalar_one()
    if state == "expired":
        await harness.admin_execute(
            "update public.access_grants set granted_at = now() - interval '31 days',"
            " expires_at = now() - interval '1 day' where id = :id",
            {"id": grant_id},
        )
    elif state == "revoked":
        await harness.admin_execute(
            "update public.access_grants set revoked_at = now() where id = :id", {"id": grant_id}
        )


VISIBLE_PATIENTS = {
    # A Doctor reads Patients only through this definer (name and Medical ID, spec §6.6).
    "patients": "select patient_id::text from public.my_granted_patients()",
    "uploads": "select distinct patient_id::text from public.uploads",
    "reports": "select distinct patient_id::text from public.reports",
    "findings": "select distinct patient_id::text from public.findings",
}


async def _visible_patients(harness: Harness, actor: Actor, table: str) -> set[str]:
    async with harness.session_as(actor) as session:
        return set((await session.execute(text(VISIBLE_PATIENTS[table]))).scalars().all())


@pytest.mark.parametrize("table", list(VISIBLE_PATIENTS))
async def test_an_active_grant_shows_that_patients_record_only(
    harness: Harness, record: Record, table: str
) -> None:
    await _grant(harness, record.patient, record.doctor, "active")

    assert await _visible_patients(harness, record.doctor, table) == {record.patient.user_id}


@pytest.mark.parametrize("state", ["none", "expired", "revoked"])
@pytest.mark.parametrize("table", list(VISIBLE_PATIENTS))
async def test_without_an_active_grant_a_doctor_sees_nothing(
    harness: Harness, record: Record, table: str, state: GrantState
) -> None:
    await _grant(harness, record.patient, record.doctor, state)

    assert await _visible_patients(harness, record.doctor, table) == set()


async def test_the_record_is_visible_up_to_the_grants_expiry_and_not_after(
    harness: Harness, record: Record
) -> None:
    await _grant(harness, record.patient, record.doctor, "active")
    assert await _visible_patients(harness, record.doctor, "findings") == {record.patient.user_id}

    await harness.admin_execute(
        "update public.access_grants set granted_at = now() - interval '2 days',"
        " expires_at = now() - interval '1 second' where patient_id = :p",
        {"p": UUID(record.patient.user_id)},
    )

    assert await _visible_patients(harness, record.doctor, "findings") == set()


async def test_a_granted_doctor_still_cannot_read_files_through_storage(
    harness: Harness, record: Record
) -> None:
    await _grant(harness, record.patient, record.doctor, "active")

    async with harness.session_as(record.doctor) as session:
        names = (
            await session.execute(
                text("select name from storage.objects where bucket_id = 'uploads'")
            )
        ).all()

    assert names == []


WRITES = [
    "insert into public.uploads (patient_id, sha256, mime_type, size_bytes)"
    " values (:patient, repeat('a', 64), 'application/pdf', 1)",
    "update public.uploads set status = 'failed' where id = :upload",
    "delete from public.uploads where id = :upload",
    "insert into public.reports (upload_id, patient_id, position, report_type)"
    " values (:upload, :patient, 9, 'other')",
    "update public.reports set report_type = 'other' where upload_id = :upload",
    "delete from public.reports where upload_id = :upload",
    "insert into public.findings (report_id, patient_id, position, kind, test_as_printed,"
    " value_as_printed) select id, patient_id, 99, 'test', 'Hb', '1' from public.reports"
    " where upload_id = :upload",
    "update public.findings set value_as_printed = '0' where patient_id = :patient",
    "update public.findings set deleted_at = now() where patient_id = :patient",
    "delete from public.findings where patient_id = :patient",
    "update public.patients set full_name = 'Changed' where user_id = :patient",
    "delete from public.patients where user_id = :patient",
]


@pytest.mark.parametrize("statement", WRITES)
async def test_a_granted_doctor_cannot_write_any_record_table(
    harness: Harness, record: Record, statement: str
) -> None:
    """Refused outright, or (where the column grant exists for the Patient's own row) the row
    is invisible to the write and nothing changes."""
    await _grant(harness, record.patient, record.doctor, "active")
    params = {"patient": UUID(record.patient.user_id), "upload": UUID(record.upload_id)}

    try:
        async with harness.session_as(record.doctor) as session:
            result = await session.execute(text(statement), params)
            changed = result.rowcount  # type: ignore[attr-defined]
    except DBAPIError as e:
        assert re.search("permission denied|row-level security", str(e))
    else:
        assert changed == 0


@pytest.mark.parametrize("function", ["complete_upload", "retry_upload"])
async def test_a_granted_doctor_cannot_move_an_uploads_status(
    harness: Harness, record: Record, function: str
) -> None:
    await _grant(harness, record.patient, record.doctor, "active")

    async with harness.session_as(record.doctor) as session:
        result = await session.scalar(
            text(f"select public.{function}(:id)"),
            {"id": UUID(record.upload_id)},
        )

    assert result is None
