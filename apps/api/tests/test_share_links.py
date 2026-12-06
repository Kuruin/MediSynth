"""Share links (spec #23 stories 21-22, §7): a Patient creates a link (1 hour, 24 hours default,
7 days), lists and revokes it; anyone with its token views the Patient's record read-only
without signing in until it expires. Create, revoke and every open are in the Access log."""

from collections.abc import AsyncGenerator
from datetime import datetime, timedelta

import pytest
from httpx import AsyncClient

from medisynth.worker.processing import Processor
from tests.harness import Actor, Harness
from tests.test_timeline import processed
from tests.test_timeline import processor as processor
from tests.test_uploads import onboard_with_consent


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    actor = await harness.create_user("share_patient")
    await onboard_with_consent(client, actor)
    yield actor
    await harness.delete_user(actor)


async def _create(client: AsyncClient, patient: Actor, **body: str) -> dict[str, str]:
    created = await client.post("/share-links", json=body, headers=patient.headers)
    assert created.status_code == 201, created.text
    return created.json()


async def _log(client: AsyncClient, patient: Actor) -> list[tuple[str, str, str | None]]:
    log = (await client.get("/access-log", headers=patient.headers)).json()["entries"]
    return [
        (e["actor"]["type"], e["action"], e["target_id"])
        for e in reversed(log)
        if e["action"].startswith("share_link")
    ]


def _lifetime(link: dict[str, str]) -> timedelta:
    return datetime.fromisoformat(link["expires_at"]) - datetime.fromisoformat(link["created_at"])


async def test_a_link_lasts_24_hours_by_default_and_its_creation_is_logged(
    client: AsyncClient, patient: Actor
) -> None:
    link = await _create(client, patient)

    assert _lifetime(link) == timedelta(hours=24)
    assert len(link["token"]) == 43
    assert await _log(client, patient) == [("patient", "share_link.create", link["id"])]


@pytest.mark.parametrize(("duration", "hours"), [("1h", 1), ("24h", 24), ("7d", 168)])
async def test_the_patient_chooses_how_long_it_lasts(
    client: AsyncClient, patient: Actor, duration: str, hours: int
) -> None:
    link = await _create(client, patient, duration=duration)
    assert _lifetime(link) == timedelta(hours=hours)


async def test_other_durations_are_refused(client: AsyncClient, patient: Actor) -> None:
    refused = await client.post("/share-links", json={"duration": "30d"}, headers=patient.headers)
    assert refused.status_code == 422


async def test_the_patient_lists_active_links_without_their_tokens(
    client: AsyncClient, patient: Actor
) -> None:
    first = await _create(client, patient)
    second = await _create(client, patient, duration="1h")

    listed = await client.get("/share-links", headers=patient.headers)

    assert listed.status_code == 200
    links = listed.json()
    assert [link["id"] for link in links] == [second["id"], first["id"]]
    assert all("token" not in link for link in links)


async def test_revoking_stops_the_link_and_is_logged(client: AsyncClient, patient: Actor) -> None:
    link = await _create(client, patient)

    revoked = await client.delete(f"/share-links/{link['id']}", headers=patient.headers)
    again = await client.delete(f"/share-links/{link['id']}", headers=patient.headers)
    opened = await client.get(f"/public/share/{link['token']}")

    assert revoked.status_code == 204
    assert again.status_code == 404
    assert again.json()["type"] == "https://medisynth.app/problems/share-link-not-active"
    assert (await client.get("/share-links", headers=patient.headers)).json() == []
    assert opened.status_code == 404
    assert opened.json()["type"] == "https://medisynth.app/problems/share-link-not-found"
    assert await _log(client, patient) == [
        ("patient", "share_link.create", link["id"]),
        ("patient", "share_link.revoke", link["id"]),
    ]


async def test_another_patient_cannot_revoke_the_link(
    harness: Harness, client: AsyncClient, patient: Actor
) -> None:
    link = await _create(client, patient)
    other = await harness.create_user("share_other")
    try:
        await onboard_with_consent(client, other)
        refused = await client.delete(f"/share-links/{link['id']}", headers=other.headers)
        assert refused.status_code == 404
    finally:
        await harness.delete_user(other)
    assert (await client.get(f"/public/share/{link['token']}")).status_code == 200


async def test_anyone_with_the_token_views_the_record_and_the_open_is_logged(
    client: AsyncClient, patient: Actor, processor: Processor
) -> None:
    upload = await processed(client, patient, processor, "S018.pdf")  # 2 labs + a prescription
    link = await _create(client, patient)
    own = (await client.get("/timeline", headers=patient.headers)).json()

    opened = await client.get(f"/public/share/{link['token']}")  # no Authorization header

    assert opened.status_code == 200, opened.text
    record = opened.json()
    assert record["timeline"] == own
    assert [r["upload_id"] for r in record["timeline"]["reports"]] == [upload["id"]] * 3
    assert record["patient"]["sex"] in ("female", "male", "other")
    assert set(record["patient"]) == {"full_name", "age", "sex"}  # no date of birth or IDs
    assert record["expires_at"] is not None
    assert await _log(client, patient) == [
        ("patient", "share_link.create", link["id"]),
        ("share_link", "share_link.open", patient.user_id),
    ]


async def test_the_shared_record_shows_corrections_and_leaves_out_deleted_findings(
    client: AsyncClient, patient: Actor, processor: Processor
) -> None:
    await processed(client, patient, processor, "S001.pdf")
    findings = (await client.get("/timeline", headers=patient.headers)).json()["reports"][0][
        "findings"
    ]
    tg = next(f for f in findings if f["test_as_printed"] == "TG")
    deleted = next(f for f in findings if f["id"] != tg["id"])
    url = f"/findings/{tg['id']}"
    await client.patch(url, headers=patient.headers, json={"value_as_printed": "1.79"})
    await client.patch(url, headers=patient.headers, json={"unit": "mmol/L"})
    await client.patch(url, headers=patient.headers, json={"value_as_printed": "17.9"})
    await client.delete(f"/findings/{deleted['id']}", headers=patient.headers)
    link = await _create(client, patient)
    own = (await client.get("/timeline", headers=patient.headers)).json()

    shared = (await client.get(f"/public/share/{link['token']}")).json()["timeline"]

    assert shared == own
    shared_findings = shared["reports"][0]["findings"]
    assert deleted["id"] not in [f["id"] for f in shared_findings]
    shared_tg = next(f for f in shared_findings if f["id"] == tg["id"])
    assert shared_tg["value_as_printed"] == "179"
    assert [
        (c["field"], c["original_value"], c["corrected_value"]) for c in shared_tg["corrections"]
    ] == [("value_as_printed", "179", "17.9"), ("unit", "mg/dL", "mmol/L")]


async def test_a_wrong_token_is_not_found(client: AsyncClient, patient: Actor) -> None:
    await _create(client, patient)
    missing = await client.get(f"/public/share/{'x' * 43}")
    assert missing.status_code == 404


async def test_creating_a_link_needs_processing_consent(
    harness: Harness, client: AsyncClient
) -> None:
    actor = await harness.create_user("share_no_consent")
    try:
        onboarded = await client.post(
            "/onboarding",
            json={
                "role": "patient",
                "full_name": "No Consent",
                "date_of_birth": "1990-01-01",
                "sex": "male",
                "preferred_language": "en",
            },
            headers=actor.headers,
        )
        assert onboarded.status_code == 201, onboarded.text
        refused = await client.post("/share-links", json={}, headers=actor.headers)
        assert refused.status_code == 403
        assert refused.json()["type"] == "https://medisynth.app/problems/consent-required"
    finally:
        await harness.delete_user(actor)


async def test_doctors_cannot_use_share_links(client: AsyncClient, harness: Harness) -> None:
    doctor = await harness.create_user("share_doctor")
    try:
        onboarded = await client.post(
            "/onboarding",
            json={
                "role": "doctor",
                "full_name": "Dr Share",
                "specialization": "General",
                "registration_number": "MMC-1",
                "registration_council": "Maharashtra Medical Council",
            },
            headers=doctor.headers,
        )
        assert onboarded.status_code == 201, onboarded.text
        for method, path in (("post", "/share-links"), ("get", "/share-links")):
            refused = await client.request(method, path, json={}, headers=doctor.headers)
            assert refused.status_code == 403
            assert refused.json()["type"] == "https://medisynth.app/problems/wrong-role"
    finally:
        await harness.delete_user(doctor)
