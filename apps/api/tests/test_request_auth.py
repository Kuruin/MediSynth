"""An endpoint taking ``UserSession`` verifies the JWT and queries as that user."""

from collections.abc import AsyncGenerator

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from medisynth.api import create_app
from medisynth.api.deps import UserSession
from tests.harness import Actors, Harness, ProbeTable


@pytest.fixture
async def probe_client(harness: Harness, probe: ProbeTable) -> AsyncGenerator[AsyncClient]:
    app: FastAPI = create_app(harness.settings)

    @app.get("/probe-owners")
    async def probe_owners(session: UserSession) -> list[str]:  # pyright: ignore[reportUnusedFunction]
        rows = await session.execute(text(f"select owner::text from {probe.name}"))  # noqa: S608
        return list(rows.scalars().all())

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def test_a_signed_in_patient_gets_only_their_rows(
    probe_client: AsyncClient, actors: Actors
) -> None:
    response = await probe_client.get("/probe-owners", headers=actors.patient_b.headers)

    assert response.status_code == 200
    assert response.json() == [actors.patient_b.user_id]


async def test_no_token_is_a_problem_json_401(probe_client: AsyncClient) -> None:
    response = await probe_client.get("/probe-owners")

    assert response.status_code == 401
    assert response.headers["content-type"] == "application/problem+json"
    assert response.headers["www-authenticate"] == "Bearer"


async def test_a_forged_token_is_rejected(probe_client: AsyncClient, actors: Actors) -> None:
    token = actors.patient_a.access_token
    assert token is not None
    header, payload, signature = token.split(".")
    forged = f"{header}.{payload}.{signature[:-4]}AAAA"

    response = await probe_client.get(
        "/probe-owners", headers={"Authorization": f"Bearer {forged}"}
    )

    assert response.status_code == 401


async def test_the_service_role_key_cannot_act_as_a_user(
    probe_client: AsyncClient, harness: Harness
) -> None:
    response = await probe_client.get(
        "/probe-owners", headers={"Authorization": f"Bearer {harness.supabase.secret_key}"}
    )

    assert response.status_code == 401
