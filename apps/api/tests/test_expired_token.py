"""An expired access token is rejected, even when its signature is valid.

Local Supabase Auth signs with a key the tests don't hold, so these tests stand up their own
signing key and serve its JWKS to the verifier through a mock HTTP transport.
"""

import json
import time
from collections.abc import AsyncGenerator
from typing import Any
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from httpx import ASGITransport, AsyncClient
from jwt.algorithms import ECAlgorithm

from medisynth.api import create_app
from medisynth.api.jwt import JwksVerifier
from medisynth.settings import Settings
from tests.harness import LocalSupabase

SUPABASE_URL = "http://supabase.test"
KID = "test-key"


@pytest.fixture(scope="module")
def signing_key() -> ec.EllipticCurvePrivateKey:
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
async def client(
    signing_key: ec.EllipticCurvePrivateKey, local_supabase: LocalSupabase
) -> AsyncGenerator[AsyncClient]:
    public_jwk: dict[str, Any] = json.loads(ECAlgorithm.to_jwk(signing_key.public_key()))
    jwks = {"keys": [{**public_jwk, "kid": KID, "alg": "ES256", "use": "sig"}]}

    def serve_jwks(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/auth/v1/.well-known/jwks.json"
        return httpx.Response(200, json=jwks)

    verifier = JwksVerifier(SUPABASE_URL, transport=httpx.MockTransport(serve_jwks))
    # /me reads the user's profile, so the app still needs the local database.
    database_url = local_supabase.api_settings().database_url
    app = create_app(
        Settings(database_url=database_url, supabase_url=SUPABASE_URL), verifier=verifier
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def _token(key: ec.EllipticCurvePrivateKey, *, expires_in: int) -> str:
    now = int(time.time())
    claims = {
        "sub": str(uuid4()),
        "email": "someone@test.medisynth.local",
        "role": "authenticated",
        "aud": "authenticated",
        "iss": f"{SUPABASE_URL}/auth/v1",
        "iat": now - 7200,
        "exp": now + expires_in,
    }
    return jwt.encode(claims, key, algorithm="ES256", headers={"kid": KID})


async def test_a_current_token_signed_by_the_project_key_is_accepted(
    client: AsyncClient, signing_key: ec.EllipticCurvePrivateKey
) -> None:
    token = _token(signing_key, expires_in=600)

    response = await client.get("/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200


async def test_an_expired_token_is_401(
    client: AsyncClient, signing_key: ec.EllipticCurvePrivateKey
) -> None:
    token = _token(signing_key, expires_in=-60)

    response = await client.get("/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.headers["content-type"] == "application/problem+json"
