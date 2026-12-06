"""Every real route sits behind a role guard (``PATIENTS_ONLY`` or ``DOCTORS_ONLY``).

Walks the app's own OpenAPI paths and calls each one as a signed-in user with no role yet:
a guarded route answers 403 ``wrong-role`` before it looks at anything else. A new route
without a guard fails here unless it is added to ``UNGUARDED`` with a reason."""

import re
import uuid
from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient

from medisynth.api import create_app
from tests.harness import Actor, Harness, LocalSupabase

WRONG_ROLE = "https://medisynth.app/problems/wrong-role"

# (method, path) pairs that are deliberately open to any signed-in user or to anyone.
UNGUARDED: dict[tuple[str, str], str] = {
    ("GET", "/health"): "liveness probe",
    ("GET", "/me"): "a user with no role reads who they are",
    ("POST", "/onboarding"): "a user with no role picks one here",
}
PUBLIC_PREFIX = "/public/"  # token-checked by SECURITY DEFINER functions, no account
# Routes that check the role in the handler, after body validation, need a valid body.
VALID_BODIES: dict[tuple[str, str], dict[str, object]] = {
    ("PATCH", "/me"): {"preferred_language": "en"},
}


def _routes(paths: dict[str, dict[str, object]]) -> list[tuple[str, str]]:
    return [
        (method.upper(), path)
        for path, operations in paths.items()
        for method in operations
        if method in {"get", "post", "put", "patch", "delete"}
    ]


def _guarded_routes() -> list[tuple[str, str]]:
    paths = create_app().openapi()["paths"]
    return [
        route
        for route in _routes(paths)
        if route not in UNGUARDED and not route[1].startswith(PUBLIC_PREFIX)
    ]


@pytest.fixture(scope="module")
async def client(local_supabase: LocalSupabase) -> AsyncGenerator[AsyncClient]:
    app = create_app(local_supabase.api_settings())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.fixture(scope="module")
async def newcomer(harness: Harness) -> AsyncGenerator[Actor]:
    actor = await harness.create_user("route_guard_newcomer")
    try:
        yield actor
    finally:
        await harness.delete_user(actor)


def test_the_route_list_is_not_empty() -> None:
    assert len(_guarded_routes()) > 20


@pytest.mark.parametrize(("method", "path"), _guarded_routes())
async def test_every_route_needs_a_role(
    client: AsyncClient, newcomer: Actor, method: str, path: str
) -> None:
    concrete = re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path)

    body = VALID_BODIES.get((method, path), {})

    response = await client.request(method, concrete, headers=newcomer.headers, json=body)

    assert response.status_code == 403, f"{method} {path} has no role guard"
    assert response.json()["type"] == WRONG_ROLE
