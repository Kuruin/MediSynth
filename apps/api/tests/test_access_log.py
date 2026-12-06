"""``GET /access-log`` (spec #23 story 26, §6.5, §7 Audit): a Patient reads who did what to
their record, and when, newest first, a page at a time."""

from collections.abc import AsyncGenerator
from datetime import datetime
from typing import Any

import pytest
from httpx import AsyncClient

from tests.harness import Actor, Harness

PROFILE: dict[str, Any] = {
    "role": "patient",
    "full_name": "Asha Patil",
    "date_of_birth": "1984-03-17",
    "sex": "female",
    "preferred_language": "mr",
}


async def _new_patient(harness: Harness, client: AsyncClient, name: str) -> Actor:
    """A Patient who has onboarded and accepted the current terms (one Access log row)."""
    actor = await harness.create_user(name)
    response = await client.post("/onboarding", json=PROFILE, headers=actor.headers)
    assert response.status_code == 201
    current = await client.get("/consents/current", headers=actor.headers)
    version = current.json()["terms"]["version"]
    response = await client.post(
        "/consents", json={"terms_version": version}, headers=actor.headers
    )
    assert response.status_code == 201
    return actor


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    actor = await _new_patient(harness, client, "access_log_patient")
    yield actor
    await harness.delete_user(actor)


async def test_a_patient_reads_their_own_access_log(client: AsyncClient, patient: Actor) -> None:
    response = await client.get("/access-log", headers=patient.headers)

    assert response.status_code == 200
    body = response.json()
    assert [
        (e["action"], e["actor"]["type"], e["actor"]["id"], e["target_type"])
        for e in body["entries"]
    ] == [("consent.accept", "patient", patient.user_id, "processing_consent")]
    assert body["entries"][0]["at"]
    assert body["next_cursor"] is None


async def _log(harness: Harness, patient: Actor, at: str, action: str, **row: Any) -> None:
    """Write an Access log row about ``patient`` as some other feature would."""
    await harness.admin_execute(
        "insert into public.access_log (patient_id, at, action, actor_type, actor_id,"
        " target_type, target_id)"
        " values (:p, cast(:at as timestamptz), :action, :actor_type, cast(:actor_id as uuid),"
        " :target_type, cast(:target_id as uuid))",
        {
            "p": patient.user_id,
            "at": datetime.fromisoformat(at),
            "action": action,
            "actor_type": "patient",
            "actor_id": patient.user_id,
            "target_type": None,
            "target_id": None,
            **row,
        },
    )


async def _all_pages(client: AsyncClient, actor: Actor, limit: int) -> list[list[dict[str, Any]]]:
    pages: list[list[dict[str, Any]]] = []
    cursor: str | None = None
    while True:
        params: dict[str, Any] = {"limit": limit} | ({"cursor": cursor} if cursor else {})
        response = await client.get("/access-log", params=params, headers=actor.headers)
        assert response.status_code == 200
        body = response.json()
        pages.append(body["entries"])
        cursor = body["next_cursor"]
        if cursor is None:
            return pages


async def test_the_log_is_newest_first_and_paginated(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    for day, action in [(1, "upload.create"), (3, "record.view"), (2, "file.view")]:
        await _log(harness, patient, f"2026-01-0{day}T10:00:00+05:30", action)
    # Rows written in one transaction share a timestamp; paging must not lose or repeat one.
    for action in ["finding.correct", "finding.delete"]:
        await _log(harness, patient, "2026-01-02T10:00:00+05:30", action)

    pages = await _all_pages(client, patient, limit=2)

    assert [len(p) for p in pages] == [2, 2, 2]
    flat = [e["action"] for p in pages for e in p]
    assert flat[:2] == ["consent.accept", "record.view"]
    assert sorted(flat[2:5]) == ["file.view", "finding.correct", "finding.delete"]
    assert flat[5] == "upload.create"


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 101}, {"cursor": "not-a-cursor"}])
async def test_bad_paging_parameters_are_refused(
    client: AsyncClient, patient: Actor, params: dict[str, Any]
) -> None:
    response = await client.get("/access-log", params=params, headers=patient.headers)

    assert response.status_code in (400, 422)
    assert response.headers["content-type"].startswith("application/problem+json")


DOCTOR: dict[str, Any] = {
    "role": "doctor",
    "full_name": "Dr Kavita Rao",
    "specialization": "Cardiology",
    "registration_number": "KMC-2009-11873",
    "registration_council": "Karnataka Medical Council",
}


@pytest.fixture
async def doctor(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    actor = await harness.create_user("access_log_doctor")
    response = await client.post("/onboarding", json=DOCTOR, headers=actor.headers)
    assert response.status_code == 201
    yield actor
    await harness.delete_user(actor)


async def _entries(client: AsyncClient, actor: Actor) -> list[dict[str, Any]]:
    response = await client.get("/access-log", headers=actor.headers)
    assert response.status_code == 200
    return response.json()["entries"]


async def test_a_doctor_actor_shows_the_doctors_name(
    client: AsyncClient, harness: Harness, patient: Actor, doctor: Actor
) -> None:
    await _log(
        harness,
        patient,
        "2030-01-01T10:00:00+05:30",
        "record.view",
        actor_type="doctor",
        actor_id=doctor.user_id,
        target_type="record",
    )

    newest = (await _entries(client, patient))[0]

    assert newest["action"] == "record.view"
    assert newest["actor"] == {"type": "doctor", "id": doctor.user_id, "name": "Dr Kavita Rao"}


async def test_a_doctor_who_deleted_their_account_shows_no_name(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    gone = await harness.create_user("access_log_gone_doctor")
    assert (await client.post("/onboarding", json=DOCTOR, headers=gone.headers)).status_code == 201
    await _log(
        harness,
        patient,
        "2030-01-01T10:00:00+05:30",
        "request.create",
        actor_type="doctor",
        actor_id=gone.user_id,
    )
    await harness.delete_user(gone)

    newest = (await _entries(client, patient))[0]

    assert newest["actor"] == {"type": "doctor", "id": gone.user_id, "name": None}


@pytest.mark.parametrize(
    ("actor_type", "action"),
    [
        ("share_link", "share_link.open"),
        ("emergency_public", "emergency_card.view"),
        ("system", "account.delete"),
    ],
)
async def test_other_actors_have_no_name(
    client: AsyncClient, harness: Harness, patient: Actor, actor_type: str, action: str
) -> None:
    await _log(
        harness,
        patient,
        "2030-01-01T10:00:00+05:30",
        action,
        actor_type=actor_type,
        actor_id=None,
    )

    newest = (await _entries(client, patient))[0]

    assert newest["action"] == action
    assert newest["actor"] == {"type": actor_type, "id": None, "name": None}


async def test_only_a_patient_reads_an_access_log(client: AsyncClient, doctor: Actor) -> None:
    response = await client.get("/access-log", headers=doctor.headers)

    assert response.status_code == 403
    assert response.json()["type"] == "https://medisynth.app/problems/wrong-role"


async def test_the_access_log_needs_a_signed_in_user(client: AsyncClient) -> None:
    assert (await client.get("/access-log")).status_code == 401
