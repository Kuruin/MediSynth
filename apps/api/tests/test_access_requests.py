"""Access requests and Access grants (spec #23 stories 15, 16 and 19; ticket #42): a Doctor asks
by Medical ID, the Patient approves with a duration or declines, and the Doctor sees the
Patients who granted access. Driven through the HTTP API, as the web app uses it."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import AsyncClient

from tests.harness import Actor, Harness

PATIENT_PROFILE: dict[str, Any] = {
    "role": "patient",
    "full_name": "Asha Patil",
    "date_of_birth": "1984-03-17",
    "sex": "female",
    "preferred_language": "mr",
}
DOCTOR_PROFILE: dict[str, Any] = {
    "role": "doctor",
    "full_name": "Dr Meera Joshi",
    "specialization": "General medicine",
    "registration_number": "MMC-2011-04521",
    "registration_council": "Maharashtra Medical Council",
}


@dataclass(frozen=True)
class People:
    doctor: Actor
    other_doctor: Actor
    patient: Actor
    other_patient: Actor
    medical_id: str
    """The Patient's Medical ID."""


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
    names = ("req_doctor", "req_doctor_b", "req_patient", "req_patient_b")
    actors = [await harness.create_user(n) for n in names]
    try:
        doctor, other_doctor, patient, other_patient = actors
        await _onboard(client, doctor, DOCTOR_PROFILE)
        await _onboard(client, other_doctor, {**DOCTOR_PROFILE, "full_name": "Dr Anil Rao"})
        me = await _onboard(client, patient, PATIENT_PROFILE)
        await _onboard(client, other_patient, PATIENT_PROFILE)
        await _consent(client, patient)
        await _consent(client, other_patient)
        yield People(doctor, other_doctor, patient, other_patient, me["patient"]["medical_id"])
    finally:
        for actor in actors:
            await harness.delete_user(actor)


async def _request(client: AsyncClient, doctor: Actor, medical_id: str) -> Any:
    return await client.post(
        "/access-requests", json={"medical_id": medical_id}, headers=doctor.headers
    )


async def test_a_doctor_requests_access_by_medical_id_and_the_patient_sees_who_asked(
    client: AsyncClient, people: People
) -> None:
    created = await _request(client, people.doctor, people.medical_id)

    assert created.status_code == 201
    assert created.json()["status"] == "pending"

    listed = await client.get("/access-requests", headers=people.patient.headers)
    assert listed.status_code == 200
    [request] = listed.json()
    assert request["id"] == created.json()["id"]
    assert request["status"] == "pending"
    assert request["doctor"] == {
        "full_name": "Dr Meera Joshi",
        "specialization": "General medicine",
        "registration_number": "MMC-2011-04521",
        "registration_council": "Maharashtra Medical Council",
        "registration_verified": False,
    }


async def _pending_ids(client: AsyncClient, patient: Actor) -> list[str]:
    listed = await client.get("/access-requests", headers=patient.headers)
    assert listed.status_code == 200
    return [r["id"] for r in listed.json()]


def _days_from_now(iso: str) -> float:
    return (datetime.fromisoformat(iso) - datetime.now(UTC)).total_seconds() / 86400


@pytest.mark.parametrize(("duration", "days"), [("7d", 7), ("30d", 30), ("6mo", 182), ("1y", 365)])
async def test_approving_creates_a_grant_for_the_chosen_duration_and_the_doctor_sees_the_patient(
    client: AsyncClient, people: People, duration: str, days: int
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()

    approved = await client.post(
        f"/access-requests/{request['id']}/approve",
        json={"duration": duration},
        headers=people.patient.headers,
    )

    assert approved.status_code == 200
    assert _days_from_now(approved.json()["expires_at"]) == pytest.approx(days, abs=3)
    assert await _pending_ids(client, people.patient) == []
    mine = await client.get("/doctor/patients", headers=people.doctor.headers)
    assert mine.status_code == 200
    assert mine.json() == [
        {
            "patient_id": people.patient.user_id,
            "medical_id": people.medical_id,
            "full_name": "Asha Patil",
            "expires_at": approved.json()["expires_at"],
        }
    ]


async def test_approval_lasts_30_days_by_default(client: AsyncClient, people: People) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()

    approved = await client.post(
        f"/access-requests/{request['id']}/approve", headers=people.patient.headers
    )

    assert approved.status_code == 200
    assert _days_from_now(approved.json()["expires_at"]) == pytest.approx(30, abs=0.1)


async def test_a_declined_request_creates_no_grant(client: AsyncClient, people: People) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()

    declined = await client.post(
        f"/access-requests/{request['id']}/decline", headers=people.patient.headers
    )

    assert declined.status_code == 200
    assert declined.json()["status"] == "declined"
    assert await _pending_ids(client, people.patient) == []
    mine = await client.get("/doctor/patients", headers=people.doctor.headers)
    assert mine.json() == []
