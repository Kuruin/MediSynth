"""Onboarding (spec #23 stories 2 and 6): a new user chooses Patient, enters a profile and
gets a Medical ID. The role never changes afterwards."""

from collections.abc import AsyncGenerator
from typing import Any

import pytest
from httpx import AsyncClient

from medisynth.domain.medical_id import is_medical_id
from tests.harness import Actor, Harness

PROFILE: dict[str, Any] = {
    "role": "patient",
    "full_name": "Asha Patil",
    "date_of_birth": "1984-03-17",
    "sex": "female",
    "preferred_language": "mr",
}


@pytest.fixture
async def newcomer(harness: Harness) -> AsyncGenerator[Actor]:
    """A user who has just signed in for the first time: no role yet."""
    actor = await harness.create_user("newcomer")
    yield actor
    await harness.delete_user(actor)


async def test_a_new_user_has_no_role_and_needs_onboarding(
    client: AsyncClient, newcomer: Actor
) -> None:
    response = await client.get("/me", headers=newcomer.headers)

    assert response.status_code == 200
    body = response.json()
    assert body["role"] is None
    assert body["onboarded"] is False
    assert body["patient"] is None


async def test_onboarding_as_a_patient_creates_the_profile_and_a_medical_id(
    client: AsyncClient, newcomer: Actor
) -> None:
    response = await client.post("/onboarding", json=PROFILE, headers=newcomer.headers)

    assert response.status_code == 201
    created = response.json()
    assert created["role"] == "patient"
    assert created["onboarded"] is True
    assert is_medical_id(created["patient"]["medical_id"])

    me = (await client.get("/me", headers=newcomer.headers)).json()
    assert me["user_id"] == newcomer.user_id
    assert me["role"] == "patient"
    assert me["onboarded"] is True
    assert me["patient"] == {
        "medical_id": created["patient"]["medical_id"],
        "full_name": "Asha Patil",
        "date_of_birth": "1984-03-17",
        "sex": "female",
        "preferred_language": "mr",
    }


async def test_a_second_onboarding_is_rejected_and_changes_nothing(
    client: AsyncClient, newcomer: Actor
) -> None:
    first = await client.post("/onboarding", json=PROFILE, headers=newcomer.headers)
    second = await client.post(
        "/onboarding",
        json={**PROFILE, "full_name": "Someone Else", "preferred_language": "en"},
        headers=newcomer.headers,
    )

    assert second.status_code == 409
    assert second.headers["content-type"] == "application/problem+json"
    assert second.json()["type"] == "https://medisynth.app/problems/already-onboarded"
    me = (await client.get("/me", headers=newcomer.headers)).json()
    assert me["patient"] == first.json()["patient"]


async def test_onboarding_as_a_doctor_is_not_open_yet(client: AsyncClient, newcomer: Actor) -> None:
    response = await client.post(
        "/onboarding", json={**PROFILE, "role": "doctor"}, headers=newcomer.headers
    )

    assert response.status_code == 422
    me = (await client.get("/me", headers=newcomer.headers)).json()
    assert me["role"] is None


@pytest.mark.parametrize(
    "change",
    [
        {"full_name": "   "},
        {"date_of_birth": "2999-01-01"},
        {"sex": "unknown"},
        {"preferred_language": "tamil"},
    ],
)
async def test_an_invalid_profile_is_rejected_without_echoing_it(
    client: AsyncClient, newcomer: Actor, change: dict[str, str]
) -> None:
    response = await client.post(
        "/onboarding", json={**PROFILE, **change}, headers=newcomer.headers
    )

    assert response.status_code == 422
    assert next(iter(change.values())) not in response.text
    me = (await client.get("/me", headers=newcomer.headers)).json()
    assert me["role"] is None


async def test_onboarding_needs_a_signed_in_user(client: AsyncClient, harness: Harness) -> None:
    response = await client.post("/onboarding", json=PROFILE)

    assert response.status_code == 401
