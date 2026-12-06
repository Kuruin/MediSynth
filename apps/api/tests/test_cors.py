"""The browser calls the API directly (ADR 0003), so the web app's origin passes CORS."""

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient

from medisynth.api import create_app
from medisynth.settings import Settings

WEB_ORIGIN = "https://app.medisynth.test"


@pytest.fixture
async def client() -> AsyncGenerator[AsyncClient]:
    app = create_app(Settings(cors_origins=[WEB_ORIGIN]))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


def _preflight(origin: str) -> dict[str, str]:
    return {
        "Origin": origin,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization",
    }


async def test_the_web_app_may_send_an_authorized_request(client: AsyncClient) -> None:
    response = await client.options("/me", headers=_preflight(WEB_ORIGIN))

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == WEB_ORIGIN
    assert "authorization" in response.headers["access-control-allow-headers"].lower()


async def test_another_origin_is_not_allowed(client: AsyncClient) -> None:
    response = await client.options("/me", headers=_preflight("https://evil.example"))

    assert "access-control-allow-origin" not in response.headers
