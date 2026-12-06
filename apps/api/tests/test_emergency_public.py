"""The Emergency card QR and its public view (spec #23 stories 24-25): the Patient gets a QR
token when the card is activated and can regenerate it, which stops the old one working;
anyone with the token sees the card's visible fields without signing in, and each view is
in the Patient's Access log."""

from collections.abc import AsyncGenerator
from typing import Any

import httpx
import pytest
from httpx import AsyncClient

from tests.harness import Actor, Harness
from tests.test_emergency_card import COMPLETE, _consented_patient  # pyright: ignore[reportPrivateUsage]

PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00"
    b"\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00"
    b"\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    """A consented Patient (preferred language Hindi) whose card is filled in, not active."""
    actor = await _consented_patient(harness, client, "public_card_patient")
    saved = await client.put(
        "/emergency-card",
        json={**COMPLETE, "medications": {"state": "value", "value": "Insulin"}},
        headers=actor.headers,
    )
    assert saved.status_code == 200
    yield actor
    await harness.delete_user(actor)


async def _activate(client: AsyncClient, patient: Actor) -> str:
    activated = await client.post("/emergency-card/activate", headers=patient.headers)
    assert activated.status_code == 200
    token = activated.json()["qr_token"]
    assert isinstance(token, str)
    return token


async def _actions(client: AsyncClient, patient: Actor) -> list[tuple[str, str]]:
    log = (await client.get("/access-log", headers=patient.headers)).json()["entries"]
    return [
        (e["actor"]["type"], e["action"]) for e in reversed(log) if e["action"].startswith("emer")
    ]


async def test_activating_issues_the_qr_token_once(client: AsyncClient, patient: Actor) -> None:
    before = (await client.get("/emergency-card", headers=patient.headers)).json()
    token = await _activate(client, patient)
    after = (await client.get("/emergency-card", headers=patient.headers)).json()
    again = await client.post("/emergency-card/activate", headers=patient.headers)

    assert before["has_qr"] is False and before["qr_token"] is None
    assert len(token) == 43
    assert after["has_qr"] is True
    assert after["qr_token"] is None  # only a hash is stored: shown once
    assert again.json()["qr_token"] is None  # already active: the QR is unchanged


async def test_anyone_with_the_token_sees_the_visible_fields_and_the_view_is_logged(
    client: AsyncClient, patient: Actor
) -> None:
    token = await _activate(client, patient)

    response = await client.get(f"/public/emergency/{token}")  # no Authorization header

    assert response.status_code == 200
    card: dict[str, Any] = response.json()
    assert card["identity"]["full_name"] == "Ravi Kulkarni"
    assert card["identity"]["sex"] == "male"
    assert card["preferred_language"] == "hi"
    assert card["photo_url"] is None
    fields = card["fields"]
    assert fields["allergies"]["value"] == [
        {"substance": "Penicillin", "reaction": "Swelling of the throat"}
    ]
    assert fields["medications"]["value"] == "Insulin"
    # Hidden by the Patient (blood group) or unanswered (implanted devices): not sent.
    assert fields["blood_group"] == {"state": None, "value": None, "visible": True}
    assert fields["implanted_devices"]["state"] is None
    assert "B+" not in response.text
    assert await _actions(client, patient) == [
        ("patient", "emergency_card.update"),
        ("patient", "emergency_card.update"),
        ("emergency_public", "emergency_card.view"),
    ]


async def test_regenerating_replaces_the_token_and_is_logged(
    client: AsyncClient, patient: Actor
) -> None:
    old = await _activate(client, patient)

    regenerated = await client.post("/emergency-card/regenerate", headers=patient.headers)

    assert regenerated.status_code == 200
    new = regenerated.json()["qr_token"]
    assert isinstance(new, str) and new != old
    gone = await client.get(f"/public/emergency/{old}")
    assert gone.status_code == 404
    assert gone.json()["type"] == "https://medisynth.app/problems/emergency-card-not-found"
    assert (await client.get(f"/public/emergency/{new}")).status_code == 200
    assert [a for _, a in await _actions(client, patient)][-2:] == [
        "emergency_card.regenerate",
        "emergency_card.view",
    ]


async def test_an_inactive_card_has_no_qr_to_regenerate(
    client: AsyncClient, patient: Actor
) -> None:
    refused = await client.post("/emergency-card/regenerate", headers=patient.headers)

    assert refused.status_code == 409
    assert refused.json()["type"] == "https://medisynth.app/problems/emergency-card-inactive"


@pytest.mark.usefixtures("harness")
async def test_an_unknown_token_is_not_found(client: AsyncClient) -> None:
    response = await client.get(f"/public/emergency/{'A' * 43}")

    assert response.status_code == 404
    assert "fields" not in response.json()


async def test_a_visible_photo_is_served_with_a_short_lived_url(
    client: AsyncClient, patient: Actor
) -> None:
    token = await _activate(client, patient)
    upload_url = (await client.post("/emergency-card/photo", headers=patient.headers)).json()[
        "upload_url"
    ]
    async with httpx.AsyncClient() as http:
        put = await http.put(upload_url, content=PNG, headers={"Content-Type": "image/png"})
        assert put.is_success

        hidden = (await client.get(f"/public/emergency/{token}")).json()
        shown_fields = {**COMPLETE, "photo_visible": True}
        await client.put("/emergency-card", json=shown_fields, headers=patient.headers)
        shown = (await client.get(f"/public/emergency/{token}")).json()

        assert hidden["photo_url"] is None
        assert shown["photo_url"] is not None
        photo = await http.get(shown["photo_url"])
        assert photo.status_code == 200
        assert photo.content == PNG
    await client.delete("/emergency-card/photo", headers=patient.headers)
