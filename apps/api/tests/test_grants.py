"""Listing and revoking Access grants (spec #23 story 18; ticket #44): the Patient sees who can
view their record and until when, and revokes any grant, which takes effect on the Doctor's
next request. Driven through the HTTP API, as the web app uses it."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Any

import pytest
from httpx import AsyncClient

from tests.harness import Actor, Harness
from tests.test_access_requests import DOCTOR_PROFILE, PATIENT_PROFILE

PROBLEMS = "https://medisynth.app/problems"


@dataclass(frozen=True)
class People:
    doctor: Actor
    other_doctor: Actor
    patient: Actor
    other_patient: Actor
    medical_id: str
    other_medical_id: str


async def _onboard(client: AsyncClient, actor: Actor, profile: dict[str, Any]) -> dict[str, Any]:
    response = await client.post("/onboarding", json=profile, headers=actor.headers)
    assert response.status_code == 201
    return response.json()


async def _consent(client: AsyncClient, actor: Actor) -> None:
    current = (await client.get("/consents/current", headers=actor.headers)).json()
    response = await client.post(
        "/consents", json={"terms_version": current["terms"]["version"]}, headers=actor.headers
    )
    assert response.status_code == 201


@pytest.fixture
async def people(harness: Harness, client: AsyncClient) -> AsyncGenerator[People]:
    names = ("grant_doctor", "grant_doctor_b", "grant_patient", "grant_patient_b")
    actors = [await harness.create_user(n) for n in names]
    try:
        doctor, other_doctor, patient, other_patient = actors
        await _onboard(client, doctor, DOCTOR_PROFILE)
        await _onboard(client, other_doctor, {**DOCTOR_PROFILE, "full_name": "Dr Anil Rao"})
        me = await _onboard(client, patient, PATIENT_PROFILE)
        other = await _onboard(client, other_patient, PATIENT_PROFILE)
        await _consent(client, patient)
        await _consent(client, other_patient)
        yield People(
            doctor,
            other_doctor,
            patient,
            other_patient,
            me["patient"]["medical_id"],
            other["patient"]["medical_id"],
        )
    finally:
        for actor in actors:
            await harness.delete_user(actor)


async def _granted(
    client: AsyncClient, doctor: Actor, patient: Actor, medical_id: str, duration: str = "30d"
) -> dict[str, Any]:
    """The Doctor asks and the Patient approves: returns the new grant."""
    request = await client.post(
        "/access-requests", json={"medical_id": medical_id}, headers=doctor.headers
    )
    assert request.status_code == 201
    approved = await client.post(
        f"/access-requests/{request.json()['id']}/approve",
        json={"duration": duration},
        headers=patient.headers,
    )
    assert approved.status_code == 200
    return approved.json()


async def _grants(client: AsyncClient, patient: Actor) -> list[dict[str, Any]]:
    listed = await client.get("/grants", headers=patient.headers)
    assert listed.status_code == 200
    return listed.json()


async def test_a_patient_lists_their_active_grants_with_each_doctors_details(
    client: AsyncClient, people: People
) -> None:
    grant = await _granted(client, people.doctor, people.patient, people.medical_id)

    assert await _grants(client, people.patient) == [
        {
            "id": grant["id"],
            "doctor_id": people.doctor.user_id,
            "doctor": {
                "full_name": "Dr Meera Joshi",
                "specialization": "General medicine",
                "registration_number": "MMC-2011-04521",
                "registration_council": "Maharashtra Medical Council",
                "registration_verified": False,
            },
            "source": "request",
            "granted_at": grant["granted_at"],
            "expires_at": grant["expires_at"],
        }
    ]


async def test_the_list_leaves_out_other_patients_grants_and_expired_ones(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    await _granted(client, people.doctor, people.other_patient, people.other_medical_id)
    expired = await _granted(client, people.doctor, people.patient, people.medical_id)
    current = await _granted(client, people.other_doctor, people.patient, people.medical_id)
    await harness.admin_execute(
        "update public.access_grants set granted_at = now() - interval '2 days',"
        " expires_at = now() - interval '1 second' where id = :id",
        {"id": expired["id"]},
    )

    assert [g["id"] for g in await _grants(client, people.patient)] == [current["id"]]


async def test_revoking_a_grant_ends_the_doctors_access_on_their_next_request(
    client: AsyncClient, people: People
) -> None:
    grant = await _granted(client, people.doctor, people.patient, people.medical_id)
    patients = await client.get("/doctor/patients", headers=people.doctor.headers)
    assert [p["patient_id"] for p in patients.json()] == [people.patient.user_id]

    revoked = await client.delete(f"/grants/{grant['id']}", headers=people.patient.headers)

    assert revoked.status_code == 204
    assert await _grants(client, people.patient) == []
    patients = await client.get("/doctor/patients", headers=people.doctor.headers)
    assert patients.json() == []


async def test_revoking_is_written_to_the_access_log(client: AsyncClient, people: People) -> None:
    grant = await _granted(client, people.doctor, people.patient, people.medical_id)

    await client.delete(f"/grants/{grant['id']}", headers=people.patient.headers)

    log = (await client.get("/access-log", headers=people.patient.headers)).json()["entries"]
    assert [
        (e["action"], e["actor"]["type"], e["actor"]["id"], e["target_type"], e["target_id"])
        for e in log
        if e["action"] == "grant.revoke"
    ] == [("grant.revoke", "patient", people.patient.user_id, "access_grant", grant["id"])]


async def _revoke(client: AsyncClient, patient: Actor, grant_id: str) -> Any:
    return await client.delete(f"/grants/{grant_id}", headers=patient.headers)


async def test_a_grant_cannot_be_revoked_twice(client: AsyncClient, people: People) -> None:
    grant = await _granted(client, people.doctor, people.patient, people.medical_id)
    assert (await _revoke(client, people.patient, grant["id"])).status_code == 204

    again = await _revoke(client, people.patient, grant["id"])

    assert again.status_code == 404
    assert again.json()["type"] == f"{PROBLEMS}/grant-not-active"


async def test_a_patient_cannot_revoke_another_patients_grant(
    client: AsyncClient, people: People
) -> None:
    grant = await _granted(client, people.doctor, people.patient, people.medical_id)

    response = await _revoke(client, people.other_patient, grant["id"])

    assert response.status_code == 404
    assert [g["id"] for g in await _grants(client, people.patient)] == [grant["id"]]
    assert await _grants(client, people.other_patient) == []


async def test_doctors_cannot_list_or_revoke_grants(client: AsyncClient, people: People) -> None:
    grant = await _granted(client, people.doctor, people.patient, people.medical_id)

    assert (await client.get("/grants", headers=people.doctor.headers)).status_code == 403
    assert (await _revoke(client, people.doctor, grant["id"])).status_code == 403
    assert [g["id"] for g in await _grants(client, people.patient)] == [grant["id"]]
