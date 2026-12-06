"""The Emergency card editor (spec #23 story 23, §6.4): a Patient fills in the fields, chooses
which optional ones are visible, and activates the card once every required field is answered.
Each field holds a value, "None known" or "Prefer not to say"; an empty field never means none.
"""

from collections.abc import AsyncGenerator
from datetime import date
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text

from tests.harness import Actor, Actors, Harness

PROFILE: dict[str, Any] = {
    "role": "patient",
    "full_name": "Ravi Kulkarni",
    "date_of_birth": "1970-01-15",
    "sex": "male",
    "preferred_language": "hi",
}


async def _consented_patient(harness: Harness, client: AsyncClient, name: str) -> Actor:
    actor = await harness.create_user(name)
    assert (
        await client.post("/onboarding", json=PROFILE, headers=actor.headers)
    ).status_code == 201
    version = (await client.get("/consents/current", headers=actor.headers)).json()["terms"][
        "version"
    ]
    accepted = await client.post(
        "/consents", json={"terms_version": version}, headers=actor.headers
    )
    assert accepted.status_code == 201
    return actor


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    """A Patient with Processing consent and no Emergency card yet."""
    actor = await _consented_patient(harness, client, "card_patient")
    yield actor
    await harness.delete_user(actor)


def _age(born: date, today: date) -> int:
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


async def test_a_new_card_is_inactive_with_every_field_unanswered(
    client: AsyncClient, patient: Actor
) -> None:
    response = await client.get("/emergency-card", headers=patient.headers)

    assert response.status_code == 200
    card = response.json()
    assert card["active"] is False
    assert card["updated_at"] is None
    assert card["identity"] == {
        "full_name": "Ravi Kulkarni",
        "age": _age(date(1970, 1, 15), date.today()),
        "sex": "male",
    }
    assert card["missing"] == [
        "allergies",
        "blood_thinners",
        "critical_conditions",
        "emergency_contacts",
    ]
    assert card["fields"]["allergies"] == {"state": None, "value": None, "visible": True}
    assert card["fields"]["blood_group"]["state"] is None


COMPLETE: dict[str, Any] = {
    "allergies": {
        "state": "value",
        "value": [{"substance": "Penicillin", "reaction": "Swelling of the throat"}],
    },
    "blood_thinners": {"state": "none_known"},
    "critical_conditions": {
        "state": "value",
        "value": {"conditions": ["diabetes", "epilepsy"], "other": None},
    },
    "emergency_contacts": {
        "state": "value",
        "value": [{"name": "Sunita Kulkarni", "relationship": "Wife", "phone": "+91 98200 12345"}],
    },
    "blood_group": {"state": "value", "value": "B+", "visible": False},
    "languages": {"state": "prefer_not_to_say"},
}


async def _log(harness: Harness, actor: Actor) -> list[tuple[Any, ...]]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(
            text(
                "select actor_type, actor_id::text, action, target_type, target_id::text"
                " from public.access_log where action like 'emergency_card.%' order by at"
            )
        )
        return [tuple(row) for row in rows]


async def test_saving_stores_the_fields_and_logs_an_update(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    saved = await client.put("/emergency-card", json=COMPLETE, headers=patient.headers)

    assert saved.status_code == 200
    card = (await client.get("/emergency-card", headers=patient.headers)).json()
    assert card == saved.json()
    assert card["active"] is False
    assert card["updated_at"] is not None
    assert card["missing"] == []
    assert card["fields"]["allergies"]["value"] == [
        {"substance": "Penicillin", "reaction": "Swelling of the throat"}
    ]
    assert card["fields"]["blood_thinners"] == {
        "state": "none_known",
        "value": None,
        "visible": True,
    }
    assert card["fields"]["medications"]["state"] is None
    assert await _log(harness, patient) == [
        ("patient", patient.user_id, "emergency_card.update", "emergency_card", patient.user_id)
    ]


async def test_activation_is_refused_until_every_required_field_is_answered(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    unanswered = ("blood_thinners", "emergency_contacts")
    partial = {k: v for k, v in COMPLETE.items() if k not in unanswered}
    await client.put("/emergency-card", json=partial, headers=patient.headers)

    refused = await client.post("/emergency-card/activate", headers=patient.headers)

    assert refused.status_code == 409
    assert refused.json()["type"] == "https://medisynth.app/problems/emergency-card-incomplete"
    assert refused.json()["missing"] == ["blood_thinners", "emergency_contacts"]
    assert (await client.get("/emergency-card", headers=patient.headers)).json()["active"] is False
    assert len(await _log(harness, patient)) == 1  # the save only


async def test_activation_accepts_none_known_and_prefer_not_to_say(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    answers = {
        **COMPLETE,
        "allergies": {"state": "prefer_not_to_say"},
        "critical_conditions": {"state": "none_known"},
    }
    await client.put("/emergency-card", json=answers, headers=patient.headers)

    activated = await client.post("/emergency-card/activate", headers=patient.headers)
    again = await client.post("/emergency-card/activate", headers=patient.headers)

    assert activated.status_code == 200
    assert activated.json()["active"] is True
    assert again.json()["active"] is True
    assert [row[2] for row in await _log(harness, patient)] == [
        "emergency_card.update",
        "emergency_card.update",
    ]


async def test_an_active_card_cannot_lose_a_required_answer(
    client: AsyncClient, patient: Actor
) -> None:
    await client.put("/emergency-card", json=COMPLETE, headers=patient.headers)
    await client.post("/emergency-card/activate", headers=patient.headers)
    emptied = {**COMPLETE, "allergies": {"state": None}}

    refused = await client.put("/emergency-card", json=emptied, headers=patient.headers)

    assert refused.status_code == 409
    assert refused.json()["missing"] == ["allergies"]
    card = (await client.get("/emergency-card", headers=patient.headers)).json()
    assert card["active"] is True
    assert card["fields"]["allergies"]["state"] == "value"


async def test_required_fields_are_always_visible_and_optional_ones_follow_the_choice(
    client: AsyncClient, patient: Actor
) -> None:
    hiding = {
        **COMPLETE,
        "allergies": {**COMPLETE["allergies"], "visible": False},
        "blood_group": {"state": "value", "value": "B+", "visible": False},
        "languages": {"state": "value", "value": "Marathi, Hindi", "visible": True},
        "photo_visible": True,
    }

    card = (await client.put("/emergency-card", json=hiding, headers=patient.headers)).json()

    fields = card["fields"]
    required = ["allergies", "blood_thinners", "critical_conditions", "emergency_contacts"]
    assert [fields[name]["visible"] for name in required] == [True] * 4
    assert fields["blood_group"]["visible"] is False
    assert fields["languages"]["visible"] is True
    assert fields["photo_visible"] is True


CONTACT: dict[str, Any] = {"name": "Sunita", "phone": "+91 98200 12345"}


@pytest.mark.parametrize(
    "fields",
    [
        {"allergies": {"state": "value", "value": []}},
        {"allergies": {"state": "value", "value": [{"substance": "Latex", "reaction": ""}]}},
        {"blood_thinners": {"state": "value", "value": "  "}},
        {"blood_thinners": {"state": "none_known", "value": "Warfarin"}},
        {"blood_thinners": {"value": "Warfarin"}},
        {"critical_conditions": {"state": "value", "value": {"conditions": []}}},
        {"emergency_contacts": {"state": "none_known"}},
        {"emergency_contacts": {"state": "value", "value": [CONTACT] * 3}},
        {"emergency_contacts": {"state": "value", "value": [{**CONTACT, "phone": "call me"}]}},
        {"blood_group": {"state": "value", "value": "Z+"}},
        {"unknown_field": {"state": "none_known"}},
    ],
)
async def test_malformed_answers_are_rejected_without_echoing_them(
    client: AsyncClient, patient: Actor, fields: dict[str, Any]
) -> None:
    response = await client.put("/emergency-card", json=fields, headers=patient.headers)

    assert response.status_code == 422
    assert "Warfarin" not in response.text
    card = (await client.get("/emergency-card", headers=patient.headers)).json()
    assert card["updated_at"] is None


async def test_a_patient_without_processing_consent_is_refused(
    client: AsyncClient, harness: Harness
) -> None:
    actor = await harness.create_user("card_no_consent")
    try:
        await client.post("/onboarding", json=PROFILE, headers=actor.headers)

        read = await client.get("/emergency-card", headers=actor.headers)
        save = await client.put("/emergency-card", json=COMPLETE, headers=actor.headers)

        assert (read.status_code, save.status_code) == (403, 403)
        assert read.json()["type"] == "https://medisynth.app/problems/consent-required"
    finally:
        await harness.delete_user(actor)


async def test_a_user_who_is_not_a_patient_is_refused(client: AsyncClient, actors: Actors) -> None:
    response = await client.get("/emergency-card", headers=actors.doctor.headers)

    assert response.status_code == 403
    assert response.json()["type"] == "https://medisynth.app/problems/wrong-role"


# A 1x1 PNG.
PHOTO = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"
)


async def _upload_photo(client: AsyncClient, actor: Actor) -> None:
    issued = await client.post("/emergency-card/photo", headers=actor.headers)
    assert issued.status_code == 200
    async with AsyncClient() as browser:
        uploaded = await browser.put(
            issued.json()["upload_url"], content=PHOTO, headers={"Content-Type": "image/png"}
        )
    assert uploaded.status_code == 200, uploaded.text


async def test_the_photo_uploads_to_the_private_bucket_under_the_patients_prefix(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    before = (await client.get("/emergency-card", headers=patient.headers)).json()

    await _upload_photo(client, patient)

    assert (before["has_photo"], before["photo_url"]) == (False, None)
    card = (await client.get("/emergency-card", headers=patient.headers)).json()
    assert card["has_photo"] is True
    async with AsyncClient() as browser:
        assert (await browser.get(card["photo_url"])).content == PHOTO
    async with harness.session_as(patient) as session:
        objects = await session.execute(
            text("select bucket_id, name from storage.objects where owner_id = :id"),
            {"id": patient.user_id},
        )
        assert [tuple(row) for row in objects] == [("emergency-photos", f"{patient.user_id}/photo")]
    async with AsyncClient() as anyone:
        public = await anyone.get(
            f"{harness.supabase.api_url}/storage/v1/object/public/"
            f"emergency-photos/{patient.user_id}/photo"
        )
    assert public.status_code >= 400
    assert [row[2] for row in await _log(harness, patient)] == ["emergency_card.update"]


async def test_a_new_photo_replaces_the_old_one_and_can_be_removed(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    await _upload_photo(client, patient)
    await _upload_photo(client, patient)

    removed = await client.delete("/emergency-card/photo", headers=patient.headers)

    assert removed.status_code == 204
    card = (await client.get("/emergency-card", headers=patient.headers)).json()
    assert (card["has_photo"], card["photo_url"]) == (False, None)
    assert len(await _log(harness, patient)) == 3


async def test_a_photo_must_be_an_image(client: AsyncClient, patient: Actor) -> None:
    issued = await client.post("/emergency-card/photo", headers=patient.headers)

    async with AsyncClient() as browser:
        uploaded = await browser.put(
            issued.json()["upload_url"],
            content=b"%PDF-1.4",
            headers={"Content-Type": "application/pdf"},
        )

    assert uploaded.status_code >= 400
    card = (await client.get("/emergency-card", headers=patient.headers)).json()
    assert card["has_photo"] is False


async def test_another_patient_cannot_read_the_photo(
    client: AsyncClient, harness: Harness, patient: Actor, actors: Actors
) -> None:
    await _upload_photo(client, patient)

    async with AsyncClient() as other:
        signed = await other.post(
            f"{harness.supabase.api_url}/storage/v1/object/sign/"
            f"emergency-photos/{patient.user_id}/photo",
            json={"expiresIn": 60},
            headers=actors.patient_b.headers,
        )
        listed = await other.post(
            f"{harness.supabase.api_url}/storage/v1/object/list/emergency-photos",
            json={"prefix": f"{patient.user_id}/"},
            headers=actors.patient_b.headers,
        )

    assert signed.status_code >= 400
    assert listed.json() == []
