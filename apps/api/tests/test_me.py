"""``GET /me``: who the signed-in user is. Rejects a missing, forged or expired token."""

from httpx import AsyncClient

from tests.harness import Actors


async def test_me_returns_the_signed_in_user(client: AsyncClient, actors: Actors) -> None:
    response = await client.get("/me", headers=actors.patient_a.headers)

    assert response.status_code == 200
    body = response.json()
    assert body["user_id"] == actors.patient_a.user_id
    assert body["email"] == actors.patient_a.email


async def test_me_without_a_token_is_401(client: AsyncClient, actors: Actors) -> None:
    response = await client.get("/me")

    assert response.status_code == 401
    assert response.headers["content-type"] == "application/problem+json"


async def test_me_with_a_forged_token_is_401(client: AsyncClient, actors: Actors) -> None:
    token = actors.patient_a.access_token
    assert token is not None
    header, payload, signature = token.split(".")

    response = await client.get(
        "/me", headers={"Authorization": f"Bearer {header}.{payload}.{signature[:-4]}AAAA"}
    )

    assert response.status_code == 401
