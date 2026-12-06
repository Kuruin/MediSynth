"""RLS on ``finding_corrections`` and Finding deletion (spec #23 §6.2, §6.6), checked through
the user's own session: a Patient corrects and deletes only their own Findings, Corrections are
append-only and their original value comes from the Finding, and only the Patient, or a Doctor
with an active Access grant, sees them."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.db.people import onboard_doctor
from medisynth.extraction import FixtureExtractor
from tests.harness import ANON, Actor, Harness
from tests.test_access_rls import DOCTOR
from tests.test_processing import FIXTURES
from tests.test_uploads import onboard_with_consent, upload_file


@dataclass(frozen=True)
class Record:
    a: Actor
    b: Actor
    doctor: Actor
    finding_a: UUID
    """Patient A's TG result, corrected once (value_as_printed 179 -> 17.9)."""
    finding_b: UUID


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


async def _tg(harness: Harness, actor: Actor) -> UUID:
    async with harness.session_as(actor) as s:
        return (
            await s.execute(text("select id from public.findings where test_as_printed = 'TG'"))
        ).scalar_one()


@pytest.fixture
async def record(harness: Harness, client: AsyncClient) -> AsyncGenerator[Record]:
    made = [await harness.create_user(n) for n in ("frls_a", "frls_b", "frls_doctor")]
    try:
        async with harness.processor(FixtureExtractor(FIXTURES)) as processor:
            for patient in made[:2]:
                await onboard_with_consent(client, patient)
                upload = await upload_file(client, patient, (FIXTURES / "S001.pdf").read_bytes())
                await processor.process(UUID(upload["id"]))
        async with harness.session_as(made[2]) as s:
            await onboard_doctor(s, _uid(made[2]), DOCTOR)
        finding_a = await _tg(harness, made[0])
        got = await client.patch(
            f"/findings/{finding_a}", headers=made[0].headers, json={"value_as_printed": "17.9"}
        )
        assert got.status_code == 200, got.text
        yield Record(*made, finding_a=finding_a, finding_b=await _tg(harness, made[1]))
    finally:
        for actor in made:
            await harness.delete_user(actor)


CORRECTIONS = "select finding_id, original_value, corrected_value from public.finding_corrections"
LATEST = "select finding_id from public.finding_latest_corrections"
INSERT = (
    "insert into public.finding_corrections (finding_id, patient_id, field, corrected_value)"
    " values (:finding, :patient, 'value_as_printed', '1')"
)
DELETE = "update public.findings set deleted_at = now() where id = :id returning id"


async def _rows(harness: Harness, actor: Actor, sql: str) -> list[tuple[object, ...]]:
    async with harness.session_as(actor) as s:
        return [tuple(r) for r in await s.execute(text(sql))]


async def test_a_patient_sees_only_their_own_corrections(harness: Harness, record: Record) -> None:
    assert await _rows(harness, record.a, CORRECTIONS) == [(record.finding_a, "179", "17.9")]
    assert await _rows(harness, record.b, CORRECTIONS) == []
    assert await _rows(harness, record.b, LATEST) == []


async def test_a_doctor_sees_corrections_only_with_an_active_grant(
    harness: Harness, record: Record
) -> None:
    assert await _rows(harness, record.doctor, CORRECTIONS) == []
    async with harness.session_as(record.a) as s:
        await s.execute(
            text(
                "insert into public.access_grants (patient_id, doctor_id, source, expires_at)"
                " values (:p, :d, 'request', now() + interval '30 days')"
            ),
            {"p": _uid(record.a), "d": _uid(record.doctor)},
        )

    assert await _rows(harness, record.doctor, LATEST) == [(record.finding_a,)]
    await harness.admin_execute(
        "update public.access_grants set revoked_at = now() where patient_id = :p",
        {"p": _uid(record.a)},
    )
    assert await _rows(harness, record.doctor, LATEST) == []


@pytest.mark.parametrize("sql", [CORRECTIONS, LATEST])
async def test_anon_reads_nothing(harness: Harness, record: Record, sql: str) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        await _rows(harness, ANON, sql)


@pytest.mark.parametrize("as_patient", ["a", "b"])
async def test_patient_b_cannot_correct_patient_as_finding(
    harness: Harness, record: Record, as_patient: str
) -> None:
    # B cannot see the Finding, so the insert trigger refuses it whoever it claims it for (the
    # insert policy and the foreign key to the Finding would refuse it too).
    patient = record.a if as_patient == "a" else record.b
    with pytest.raises(DBAPIError, match="finding_not_found"):
        async with harness.session_as(record.b) as s:
            await s.execute(text(INSERT), {"finding": record.finding_a, "patient": _uid(patient)})


async def test_patient_b_cannot_delete_patient_as_finding(harness: Harness, record: Record) -> None:
    async with harness.session_as(record.b) as s:
        changed = (await s.execute(text(DELETE), {"id": record.finding_a})).all()

    assert changed == []
    assert await _rows(harness, record.a, "select deleted_at from public.findings") == [(None,)] * 5


async def test_a_deleted_finding_stays_deleted_and_takes_no_corrections(
    harness: Harness, record: Record
) -> None:
    async with harness.session_as(record.b) as s:
        assert (await s.execute(text(DELETE), {"id": record.finding_b})).all() != []
    async with harness.session_as(record.b) as s:
        restored = await s.execute(
            text("update public.findings set deleted_at = null where id = :id returning id"),
            {"id": record.finding_b},
        )
        assert restored.all() == []
    with pytest.raises(DBAPIError, match="finding_not_found"):
        async with harness.session_as(record.b) as s:
            await s.execute(text(INSERT), {"finding": record.finding_b, "patient": _uid(record.b)})


async def test_the_original_value_comes_from_the_finding(harness: Harness, record: Record) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(record.b) as s:
            await s.execute(
                text(
                    "insert into public.finding_corrections"
                    " (finding_id, patient_id, field, original_value, corrected_value)"
                    " values (:finding, :patient, 'value_as_printed', 'made up', '1')"
                ),
                {"finding": record.finding_b, "patient": _uid(record.b)},
            )


async def test_a_field_of_the_other_kind_is_refused(harness: Harness, record: Record) -> None:
    with pytest.raises(DBAPIError, match="field_not_correctable"):
        async with harness.session_as(record.b) as s:
            await s.execute(
                text(
                    "insert into public.finding_corrections"
                    " (finding_id, patient_id, field, corrected_value)"
                    " values (:finding, :patient, 'dose', '5 mg')"
                ),
                {"finding": record.finding_b, "patient": _uid(record.b)},
            )


@pytest.mark.parametrize(
    "sql",
    [
        "update public.finding_corrections set corrected_value = 'x'",
        "delete from public.finding_corrections",
        "update public.findings set value_as_printed = '0'",
    ],
)
async def test_corrections_are_append_only_and_findings_keep_what_was_printed(
    harness: Harness, record: Record, sql: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(record.a) as s:
            await s.execute(text(sql))


async def test_a_correction_needs_current_consent(harness: Harness, record: Record) -> None:
    await harness.admin_execute(
        "insert into public.terms_versions (version, published_at, text_url)"
        " values ('2999-12-31.39', now(), '/terms')"
    )
    try:
        with pytest.raises(DBAPIError, match="row-level security"):
            async with harness.session_as(record.b) as s:
                await s.execute(
                    text(INSERT), {"finding": record.finding_b, "patient": _uid(record.b)}
                )
    finally:
        await harness.admin_execute(
            "delete from public.terms_versions where version = '2999-12-31.39'"
        )
