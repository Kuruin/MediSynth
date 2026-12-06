"""Settings (spec #23 §9): a Patient changes their preferred language with ``PATCH /me``."""

from collections.abc import AsyncGenerator

import pytest
from httpx import AsyncClient

from tests.harness import Actor, Harness
from tests.test_uploads import onboard_with_consent


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    actor = await harness.create_user("language_patient")
    await onboard_with_consent(client, actor)  # onboards with preferred_language "hi"
    yield actor
    await harness.delete_user(actor)


async def test_a_patient_changes_their_preferred_language_and_it_persists(
    client: AsyncClient, patient: Actor
) -> None:
    changed = await client.patch("/me", json={"preferred_language": "mr"}, headers=patient.headers)

    assert changed.status_code == 200
    assert changed.json()["patient"]["preferred_language"] == "mr"
    again = await client.get("/me", headers=patient.headers)
    assert again.json()["patient"]["preferred_language"] == "mr"


async def test_an_unknown_language_is_rejected(client: AsyncClient, patient: Actor) -> None:
    changed = await client.patch("/me", json={"preferred_language": "fr"}, headers=patient.headers)

    assert changed.status_code == 422
    again = await client.get("/me", headers=patient.headers)
    assert again.json()["patient"]["preferred_language"] == "hi"


async def test_only_a_patient_has_a_preferred_language(
    client: AsyncClient, harness: Harness
) -> None:
    nobody = await harness.create_user("language_no_role")
    try:
        changed = await client.patch(
            "/me", json={"preferred_language": "en"}, headers=nobody.headers
        )
        assert changed.status_code == 403
        assert changed.json()["type"] == "https://medisynth.app/problems/wrong-role"
    finally:
        await harness.delete_user(nobody)
