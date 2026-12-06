"""Access requests and Access grants (spec #23 stories 15, 16 and 19; ticket #42): a Doctor asks
by Medical ID, the Patient approves with a duration or declines, and the Doctor sees the
Patients who granted access. Driven through the HTTP API, as the web app uses it."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text

from tests.harness import Actor, Harness

PROBLEMS = "https://medisynth.app/problems"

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


# The rules on asking


async def _age_request(harness: Harness, request_id: str, *, days: float) -> None:
    await harness.admin_execute(
        "update public.access_requests set created_at = now() - make_interval(secs => :s)"
        " where id = :id",
        {"id": request_id, "s": days * 86400},
    )


async def test_a_doctor_has_at_most_one_pending_request_per_patient(
    client: AsyncClient, people: People
) -> None:
    assert (await _request(client, people.doctor, people.medical_id)).status_code == 201

    again = await _request(client, people.doctor, people.medical_id)

    assert again.status_code == 409
    assert again.json()["type"] == f"{PROBLEMS}/request-pending"
    assert (await _request(client, people.other_doctor, people.medical_id)).status_code == 201
    assert len(await _pending_ids(client, people.patient)) == 2


async def test_a_pending_request_expires_after_7_days(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    old = (await _request(client, people.doctor, people.medical_id)).json()
    await _age_request(harness, old["id"], days=7)

    assert await _pending_ids(client, people.patient) == []
    approve = await client.post(
        f"/access-requests/{old['id']}/approve", headers=people.patient.headers
    )
    assert approve.status_code == 404
    assert approve.json()["type"] == f"{PROBLEMS}/request-not-pending"
    assert (await _request(client, people.doctor, people.medical_id)).status_code == 201


async def test_a_request_under_7_days_old_is_still_pending(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()
    await _age_request(harness, request["id"], days=6.9)

    assert await _pending_ids(client, people.patient) == [request["id"]]


async def test_no_new_request_within_24_hours_of_a_decline(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()
    await client.post(f"/access-requests/{request['id']}/decline", headers=people.patient.headers)

    again = await _request(client, people.doctor, people.medical_id)

    assert again.status_code == 409
    assert again.json()["type"] == f"{PROBLEMS}/recently-declined"
    assert (await _request(client, people.other_doctor, people.medical_id)).status_code == 201

    await harness.admin_execute(
        "update public.access_requests set decided_at = now() - interval '24 hours 1 minute'"
        " where id = :id",
        {"id": request["id"]},
    )
    assert (await _request(client, people.doctor, people.medical_id)).status_code == 201


async def test_a_doctor_with_an_active_grant_cannot_ask_again(
    client: AsyncClient, people: People
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()
    await client.post(f"/access-requests/{request['id']}/approve", headers=people.patient.headers)

    again = await _request(client, people.doctor, people.medical_id)

    assert again.status_code == 409
    assert again.json()["type"] == f"{PROBLEMS}/already-granted"


async def test_an_unknown_medical_id_is_not_found(client: AsyncClient, people: People) -> None:
    response = await _request(client, people.doctor, "MS-0000-0000")

    assert response.status_code == 404
    assert response.json()["type"] == f"{PROBLEMS}/patient-not-found"


async def test_a_typed_medical_id_is_forgiving_about_case_and_spaces(
    client: AsyncClient, people: People
) -> None:
    typed = f"  {people.medical_id.lower()} "

    assert (await _request(client, people.doctor, typed)).status_code == 201


async def test_a_malformed_medical_id_is_rejected(client: AsyncClient, people: People) -> None:
    assert (await _request(client, people.doctor, "not an id")).status_code == 422


async def test_a_patient_cannot_decide_another_patients_request(
    client: AsyncClient, people: People
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()

    for action in ("approve", "decline"):
        response = await client.post(
            f"/access-requests/{request['id']}/{action}", headers=people.other_patient.headers
        )
        assert response.status_code == 404
    assert await _pending_ids(client, people.patient) == [request["id"]]


async def test_a_decided_request_cannot_be_decided_again(
    client: AsyncClient, people: People
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()
    await client.post(f"/access-requests/{request['id']}/decline", headers=people.patient.headers)

    approve = await client.post(
        f"/access-requests/{request['id']}/approve", headers=people.patient.headers
    )

    assert approve.status_code == 404
    mine = await client.get("/doctor/patients", headers=people.doctor.headers)
    assert mine.json() == []


async def test_patients_cannot_ask_and_doctors_cannot_decide(
    client: AsyncClient, people: People
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()

    assert (await _request(client, people.other_patient, people.medical_id)).status_code == 403
    assert (await client.get("/access-requests", headers=people.doctor.headers)).status_code == 403
    approve = await client.post(
        f"/access-requests/{request['id']}/approve", headers=people.doctor.headers
    )
    assert approve.status_code == 403
    mine = await client.get("/doctor/patients", headers=people.patient.headers)
    assert mine.status_code == 403


async def test_the_doctor_list_leaves_out_expired_and_revoked_grants(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()
    await client.post(f"/access-requests/{request['id']}/approve", headers=people.patient.headers)

    for change in (
        "revoked_at = now()",
        "granted_at = now() - interval '2 days', expires_at = now() - interval '1 day'",
    ):
        await harness.admin_execute(
            "update public.access_grants set revoked_at = null,"
            " granted_at = now(), expires_at = now() + interval '1 day' where patient_id = :p",
            {"p": people.patient.user_id},
        )
        await harness.admin_execute(
            f"update public.access_grants set {change} where patient_id = :p",  # noqa: S608
            {"p": people.patient.user_id},
        )
        mine = await client.get("/doctor/patients", headers=people.doctor.headers)
        assert mine.json() == []


# The Access log


async def _log(harness: Harness, patient: Actor) -> list[tuple[str, str, str, str]]:
    async with harness.session_as(patient) as session:
        rows = await session.execute(
            text(
                "select action, actor_type, actor_id::text, target_id::text"
                " from public.access_log where action like 'request.%' order by at, action"
            )
        )
        return [(r.action, r.actor_type, r.actor_id, r.target_id) for r in rows]


async def test_asking_approving_and_declining_are_written_to_the_access_log(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    first = (await _request(client, people.doctor, people.medical_id)).json()
    second = (await _request(client, people.other_doctor, people.medical_id)).json()
    await client.post(f"/access-requests/{first['id']}/approve", headers=people.patient.headers)
    await client.post(f"/access-requests/{second['id']}/decline", headers=people.patient.headers)

    assert await _log(harness, people.patient) == [
        ("request.create", "doctor", people.doctor.user_id, first["id"]),
        ("request.create", "doctor", people.other_doctor.user_id, second["id"]),
        ("request.approve", "patient", people.patient.user_id, first["id"]),
        ("request.decline", "patient", people.patient.user_id, second["id"]),
    ]
    assert await _log(harness, people.other_patient) == []


# The Doctor's own requests (GET /doctor/requests)


async def _my_requests(client: AsyncClient, doctor: Actor) -> list[dict[str, Any]]:
    listed = await client.get("/doctor/requests", headers=doctor.headers)
    assert listed.status_code == 200, listed.text
    return listed.json()


async def test_a_doctor_sees_their_requests_with_each_patients_medical_id_and_status(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    first = (await _request(client, people.doctor, people.medical_id)).json()
    await client.post(f"/access-requests/{first['id']}/decline", headers=people.patient.headers)
    await harness.admin_execute(
        "update public.access_requests set created_at = now() - interval '3 days',"
        " decided_at = now() - interval '2 days' where id = :id",
        {"id": first["id"]},
    )
    second = (await _request(client, people.doctor, people.medical_id)).json()

    mine = await _my_requests(client, people.doctor)

    assert [(r["id"], r["medical_id"], r["status"]) for r in mine] == [
        (second["id"], people.medical_id, "pending"),
        (first["id"], people.medical_id, "declined"),
    ]
    assert mine[0]["decided_at"] is None
    assert mine[1]["decided_at"] is not None
    assert mine[0]["expires_at"] == second["expires_at"]


async def test_a_stale_request_is_listed_as_expired(
    client: AsyncClient, harness: Harness, people: People
) -> None:
    request = (await _request(client, people.doctor, people.medical_id)).json()
    await _age_request(harness, request["id"], days=8)

    [listed] = await _my_requests(client, people.doctor)

    assert listed["status"] == "expired"


async def test_a_doctor_sees_no_other_doctors_requests(client: AsyncClient, people: People) -> None:
    await _request(client, people.doctor, people.medical_id)

    assert await _my_requests(client, people.other_doctor) == []


async def test_patients_cannot_list_doctor_requests(client: AsyncClient, people: People) -> None:
    got = await client.get("/doctor/requests", headers=people.patient.headers)

    assert got.status_code == 403
    assert got.json()["type"] == f"{PROBLEMS}/wrong-role"
