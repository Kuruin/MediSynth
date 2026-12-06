"""A Doctor views a granted record (spec #23 story 20, §7 Access (Doctor); ticket #43):
``GET /doctor/patients/{patient_id}/timeline`` and ``.../uploads/{id}/file-url``, read-only,
only under an active Access grant, each view logged with the Doctor as the actor."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Any
from uuid import UUID

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import text

from medisynth.extraction import FixtureExtractor
from tests.harness import Actor, Harness
from tests.test_access_requests import DOCTOR_PROFILE
from tests.test_grants import _granted  # pyright: ignore[reportPrivateUsage]
from tests.test_processing import FIXTURES
from tests.test_uploads import onboard_with_consent, upload_file

PROBLEMS = "https://medisynth.app/problems"


@dataclass(frozen=True)
class People:
    doctor: Actor
    patient: Actor
    other_patient: Actor
    medical_id: str
    upload: dict[str, Any]
    """The Patient's processed S018 sample (three Reports)."""
    other_upload: dict[str, Any]


@pytest.fixture
async def people(harness: Harness, client: AsyncClient) -> AsyncGenerator[People]:
    names = ("drv_doctor", "drv_patient", "drv_other")
    actors = [await harness.create_user(n) for n in names]
    try:
        doctor, patient, other = actors
        assert (
            await client.post("/onboarding", json=DOCTOR_PROFILE, headers=doctor.headers)
        ).status_code == 201
        uploads: list[dict[str, Any]] = []
        async with harness.processor(FixtureExtractor(FIXTURES)) as processor:
            for actor, sample in ((patient, "S018.pdf"), (other, "S001.pdf")):
                await onboard_with_consent(client, actor)
                upload = await upload_file(client, actor, (FIXTURES / sample).read_bytes())
                await processor.process(UUID(upload["id"]))
                uploads.append(upload)
        me = (await client.get("/me", headers=patient.headers)).json()
        yield People(doctor, patient, other, me["patient"]["medical_id"], *uploads)
    finally:
        for actor in actors:
            await harness.delete_user(actor)


def _timeline_url(patient: Actor) -> str:
    return f"/doctor/patients/{patient.user_id}/timeline"


def _file_url(patient: Actor, upload_id: str) -> str:
    return f"/doctor/patients/{patient.user_id}/uploads/{upload_id}/file-url"


async def _doctor_log(harness: Harness, patient: Actor) -> list[tuple[str, ...]]:
    async with harness.session_as(patient) as session:
        rows = await session.execute(
            text(
                "select action, actor_type, actor_id::text, target_type, target_id::text,"
                " user_agent from public.access_log"
                " where actor_type = 'doctor' and action in ('record.view', 'file.view')"
                " order by at, id"
            )
        )
        return [tuple(row) for row in rows]


async def _end_grants(harness: Harness, patient: Actor, how: str) -> None:
    update = {
        "expired": "granted_at = now() - interval '31 days', expires_at = now() - interval '1 day'",
        "revoked": "revoked_at = now()",
    }[how]
    await harness.admin_execute(
        f"update public.access_grants set {update} where patient_id = :p",  # noqa: S608
        {"p": UUID(patient.user_id)},
    )


# Under an active grant


async def test_a_granted_doctor_sees_the_same_timeline_as_the_patient(
    client: AsyncClient, people: People
) -> None:
    await _granted(client, people.doctor, people.patient, people.medical_id)
    own = (await client.get("/timeline", headers=people.patient.headers)).json()

    got = await client.get(_timeline_url(people.patient), headers=people.doctor.headers)

    assert got.status_code == 200, got.text
    body = got.json()
    assert body["reports"] == own["reports"]
    assert [(r["report_type"], r["report_date"]) for r in body["reports"]] == [
        ("prescription", "2026-02-14"),
        ("lab_report", "2026-02-10"),
        ("lab_report", "2026-02-10"),
    ]


async def test_the_doctor_sees_correction_marks_and_not_deleted_findings(
    client: AsyncClient, people: People
) -> None:
    await _granted(client, people.doctor, people.patient, people.medical_id)
    own = (await client.get("/timeline", headers=people.patient.headers)).json()
    lab = next(r for r in own["reports"] if r["report_type"] == "lab_report")
    corrected, deleted = lab["findings"][:2]
    patched = await client.patch(
        f"/findings/{corrected['id']}",
        headers=people.patient.headers,
        json={"value_as_printed": "12.3"},
    )
    assert patched.status_code == 200, patched.text
    removed = await client.delete(f"/findings/{deleted['id']}", headers=people.patient.headers)
    assert removed.status_code == 204

    got = (await client.get(_timeline_url(people.patient), headers=people.doctor.headers)).json()

    findings = {f["id"]: f for r in got["reports"] for f in r["findings"]}
    assert deleted["id"] not in findings
    shown = findings[corrected["id"]]
    assert shown["value_as_printed"] == corrected["value_as_printed"]
    assert [
        (c["field"], c["original_value"], c["corrected_value"]) for c in shown["corrections"]
    ] == [("value_as_printed", corrected["value_as_printed"], "12.3")]


async def test_the_doctor_timeline_names_the_patient_and_when_access_ends(
    client: AsyncClient, people: People
) -> None:
    grant = await _granted(client, people.doctor, people.patient, people.medical_id, "7d")

    body = (await client.get(_timeline_url(people.patient), headers=people.doctor.headers)).json()

    assert body["patient"] == {
        "patient_id": people.patient.user_id,
        "medical_id": people.medical_id,
        "full_name": "Ravi Kulkarni",
        "expires_at": grant["expires_at"],
    }


async def test_viewing_the_timeline_is_logged_with_the_doctor_as_actor(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    await _granted(client, people.doctor, people.patient, people.medical_id)

    await client.get(
        _timeline_url(people.patient),
        headers={**people.doctor.headers, "User-Agent": "doctor-timeline"},
    )

    assert await _doctor_log(harness, people.patient) == [
        (
            "record.view",
            "doctor",
            people.doctor.user_id,
            "record",
            people.patient.user_id,
            "doctor-timeline",
        )
    ]


async def test_a_granted_doctor_opens_an_original_file(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    await _granted(client, people.doctor, people.patient, people.medical_id)

    got = await client.get(
        _file_url(people.patient, people.upload["id"]),
        headers={**people.doctor.headers, "User-Agent": "doctor-file"},
    )

    assert got.status_code == 200, got.text
    body = got.json()
    assert (body["mime_type"], body["expires_in"]) == ("application/pdf", 300)
    async with httpx.AsyncClient() as browser:
        opened = await browser.get(body["url"])
    assert opened.status_code == 200
    assert opened.content == (FIXTURES / "S018.pdf").read_bytes()
    assert opened.headers["content-type"] == "application/pdf"
    assert await _doctor_log(harness, people.patient) == [
        (
            "file.view",
            "doctor",
            people.doctor.user_id,
            "upload",
            people.upload["id"],
            "doctor-file",
        )
    ]


async def test_an_upload_of_another_patient_is_not_found_under_this_patient(
    client: AsyncClient, people: People
) -> None:
    await _granted(client, people.doctor, people.patient, people.medical_id)

    got = await client.get(
        _file_url(people.patient, people.other_upload["id"]), headers=people.doctor.headers
    )

    assert got.status_code == 404


async def test_an_upload_being_deleted_is_gone_from_the_doctors_view(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    await _granted(client, people.doctor, people.patient, people.medical_id)
    await harness.admin_execute(
        "update public.uploads set status = 'deleting' where id = :id",
        {"id": UUID(people.upload["id"])},
    )

    timeline = await client.get(_timeline_url(people.patient), headers=people.doctor.headers)
    file_url = await client.get(
        _file_url(people.patient, people.upload["id"]), headers=people.doctor.headers
    )

    assert timeline.json()["reports"] == []
    assert file_url.status_code == 404


# Without an active grant


@pytest.mark.parametrize("state", ["never", "expired", "revoked"])
async def test_without_an_active_grant_the_doctor_gets_nothing_and_nothing_is_logged(
    client: AsyncClient, harness: Harness, people: People, state: str
) -> None:
    if state != "never":
        await _granted(client, people.doctor, people.patient, people.medical_id)
        await _end_grants(harness, people.patient, state)

    timeline = await client.get(_timeline_url(people.patient), headers=people.doctor.headers)
    file_url = await client.get(
        _file_url(people.patient, people.upload["id"]), headers=people.doctor.headers
    )

    for got in (timeline, file_url):
        assert got.status_code == 403, got.text
        assert got.json()["type"] == f"{PROBLEMS}/no-active-grant"
        assert "reports" not in got.json()
    assert await _doctor_log(harness, people.patient) == []


async def test_a_grant_from_one_patient_opens_no_other_record(
    client: AsyncClient, people: People
) -> None:
    await _granted(client, people.doctor, people.patient, people.medical_id)

    got = await client.get(_timeline_url(people.other_patient), headers=people.doctor.headers)

    assert got.status_code == 403


async def test_patients_cannot_use_the_doctor_view(client: AsyncClient, people: People) -> None:
    got = await client.get(_timeline_url(people.patient), headers=people.patient.headers)

    assert got.status_code == 403
    assert got.json()["type"] == f"{PROBLEMS}/wrong-role"


# Read-only, no bulk export


async def test_the_doctor_view_offers_only_reads(client: AsyncClient) -> None:
    """No write method and no export route under the Doctor's view of a Patient."""
    spec = (await client.get("/openapi.json")).json()

    doctor_paths = {
        path: set(ops) for path, ops in spec["paths"].items() if path.startswith("/doctor/")
    }

    assert all(methods == {"get"} for methods in doctor_paths.values()), doctor_paths
    assert not any("export" in path for path in spec["paths"])
