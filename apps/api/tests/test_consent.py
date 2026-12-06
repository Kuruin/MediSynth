"""Processing consent (spec #23 stories 3 and 4): a new Patient accepts the current terms
version before touching records, and accepts again whenever a new version is published."""

from collections.abc import AsyncGenerator, Awaitable, Callable
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from medisynth.api import create_app
from medisynth.api.deps import ConsentedPatient
from tests.harness import Actor, Harness, LocalSupabase

PROFILE: dict[str, Any] = {
    "role": "patient",
    "full_name": "Asha Patil",
    "date_of_birth": "1984-03-17",
    "sex": "female",
    "preferred_language": "mr",
}


@pytest.fixture
async def patient(harness: Harness, client: AsyncClient) -> AsyncGenerator[Actor]:
    """A Patient who has just finished onboarding and has not accepted any terms yet."""
    actor = await harness.create_user("consent_patient")
    response = await client.post("/onboarding", json=PROFILE, headers=actor.headers)
    assert response.status_code == 201
    yield actor
    await harness.delete_user(actor)


async def _current_terms(client: AsyncClient, actor: Actor) -> dict[str, Any]:
    response = await client.get("/consents/current", headers=actor.headers)
    assert response.status_code == 200
    return response.json()


async def test_a_new_patient_has_not_accepted_the_current_terms(
    client: AsyncClient, patient: Actor
) -> None:
    current = await _current_terms(client, patient)

    assert current["terms"]["version"]
    assert current["terms"]["text_url"]
    assert current["accepted_at"] is None
    assert current["previously_accepted_version"] is None


async def test_accepting_records_consent_and_logs_it_in_the_access_log(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    version = (await _current_terms(client, patient))["terms"]["version"]

    response = await client.post(
        "/consents",
        json={"terms_version": version},
        headers={**patient.headers, "User-Agent": "consent-test"},
    )

    assert response.status_code == 201
    assert response.json()["terms"]["version"] == version
    assert response.json()["accepted_at"] is not None
    assert (await _current_terms(client, patient))["accepted_at"] is not None

    async with harness.session_as(patient) as session:
        consent_id = await session.scalar(
            text("select id from public.processing_consents where terms_version = :v"),
            {"v": version},
        )
        log = (
            await session.execute(
                text(
                    "select patient_id::text, actor_type, actor_id::text, action, target_type,"
                    " target_id, user_agent from public.access_log"
                )
            )
        ).all()
    assert [tuple(row) for row in log] == [
        (
            patient.user_id,
            "patient",
            patient.user_id,
            "consent.accept",
            "processing_consent",
            consent_id,
            "consent-test",
        )
    ]


async def test_accepting_again_adds_nothing(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    version = (await _current_terms(client, patient))["terms"]["version"]
    first = await client.post("/consents", json={"terms_version": version}, headers=patient.headers)

    second = await client.post(
        "/consents", json={"terms_version": version}, headers=patient.headers
    )

    assert second.status_code == 200
    assert second.json() == first.json()
    async with harness.session_as(patient) as session:
        consents = await session.scalar(text("select count(*) from public.processing_consents"))
        logged = await session.scalar(text("select count(*) from public.access_log"))
    assert (consents, logged) == (1, 1)


async def test_accepting_an_outdated_version_is_refused(
    client: AsyncClient, harness: Harness, patient: Actor
) -> None:
    response = await client.post(
        "/consents", json={"terms_version": "1999-01-01"}, headers=patient.headers
    )

    assert response.status_code == 409
    assert response.json()["type"] == "https://medisynth.app/problems/terms-changed"
    assert (await _current_terms(client, patient))["accepted_at"] is None
    async with harness.session_as(patient) as session:
        assert await session.scalar(text("select count(*) from public.access_log")) == 0


async def test_only_a_patient_gives_processing_consent(
    client: AsyncClient, harness: Harness
) -> None:
    newcomer = await harness.create_user("consent_newcomer")
    try:
        current = await client.get("/consents/current", headers=newcomer.headers)
        response = await client.post(
            "/consents", json={"terms_version": "2026-12-06"}, headers=newcomer.headers
        )
    finally:
        await harness.delete_user(newcomer)

    assert current.status_code == 403
    assert response.status_code == 403
    assert response.json()["type"] == "https://medisynth.app/problems/wrong-role"


async def test_consent_needs_a_signed_in_user(client: AsyncClient, harness: Harness) -> None:
    response = await client.post("/consents", json={"terms_version": "x"})

    assert response.status_code == 401


# The reusable check later tickets put on every endpoint that touches records.


@pytest.fixture
async def gated(local_supabase: LocalSupabase) -> AsyncGenerator[AsyncClient]:
    """The real app plus one record endpoint guarded by ``ConsentedPatient``."""
    app = create_app(local_supabase.api_settings())

    @app.get("/test/records")
    async def records(patient: ConsentedPatient) -> dict[str, str]:  # pyright: ignore[reportUnusedFunction]
        return {"patient_id": str(patient.user_id)}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.fixture
async def publish_new_terms(harness: Harness) -> AsyncGenerator[Callable[[], Awaitable[str]]]:
    """Publish a new terms version now; it is removed again after the test."""
    published: list[str] = []

    async def publish() -> str:
        version = f"2999-12-31.{len(published) + 1}"
        await harness.admin_execute(
            "insert into public.terms_versions (version, published_at, text_url)"
            " values (:v, now(), '/terms')",
            {"v": version},
        )
        published.append(version)
        return version

    yield publish
    for version in published:
        await harness.admin_execute(
            "delete from public.processing_consents where terms_version = :v", {"v": version}
        )
        await harness.admin_execute(
            "delete from public.terms_versions where version = :v", {"v": version}
        )


async def _accept_current(client: AsyncClient, actor: Actor) -> None:
    version = (await _current_terms(client, actor))["terms"]["version"]
    response = await client.post(
        "/consents", json={"terms_version": version}, headers=actor.headers
    )
    assert response.status_code == 201


async def test_a_patient_without_consent_cannot_touch_records(
    gated: AsyncClient, patient: Actor
) -> None:
    response = await gated.get("/test/records", headers=patient.headers)

    assert response.status_code == 403
    assert response.json()["type"] == "https://medisynth.app/problems/consent-required"


async def test_a_patient_with_current_consent_can_touch_records(
    gated: AsyncClient, client: AsyncClient, patient: Actor
) -> None:
    await _accept_current(client, patient)

    response = await gated.get("/test/records", headers=patient.headers)

    assert response.status_code == 200
    assert response.json() == {"patient_id": patient.user_id}


async def test_a_new_terms_version_makes_the_patient_accept_again(
    gated: AsyncClient,
    client: AsyncClient,
    patient: Actor,
    publish_new_terms: Callable[[], Awaitable[str]],
) -> None:
    old_version = (await _current_terms(client, patient))["terms"]["version"]
    await _accept_current(client, patient)

    new_version = await publish_new_terms()

    current = await _current_terms(client, patient)
    assert current["terms"]["version"] == new_version
    assert current["accepted_at"] is None
    assert current["previously_accepted_version"] == old_version
    refused = await gated.get("/test/records", headers=patient.headers)
    assert refused.status_code == 403
    assert refused.json()["type"] == "https://medisynth.app/problems/consent-required"

    await _accept_current(client, patient)

    assert (await gated.get("/test/records", headers=patient.headers)).status_code == 200


async def test_someone_who_is_not_a_patient_cannot_touch_records(
    gated: AsyncClient, harness: Harness
) -> None:
    newcomer = await harness.create_user("consent_newcomer")
    try:
        response = await gated.get("/test/records", headers=newcomer.headers)
    finally:
        await harness.delete_user(newcomer)

    assert response.status_code == 403
    assert response.json()["type"] == "https://medisynth.app/problems/wrong-role"
