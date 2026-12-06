from httpx import ASGITransport, AsyncClient

from medisynth.api import create_app


async def test_unknown_route_is_a_problem_json_404(client: AsyncClient) -> None:
    response = await client.get("/no-such-route")

    assert response.status_code == 404
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json() == {"type": "about:blank", "title": "Not Found", "status": 404}


async def test_unexpected_error_is_a_problem_json_500_without_internals() -> None:
    app = create_app()

    @app.get("/boom")
    async def boom() -> None:  # pyright: ignore[reportUnusedFunction]
        raise RuntimeError("secret internals")

    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        response = await c.get("/boom")

    assert response.status_code == 500
    assert response.headers["content-type"] == "application/problem+json"
    assert "secret" not in response.text


async def test_validation_error_does_not_echo_submitted_values() -> None:
    app = create_app()

    @app.get("/needs-int")
    async def needs_int(n: int) -> int:  # pyright: ignore[reportUnusedFunction]
        return n

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        response = await c.get("/needs-int", params={"n": "Haemoglobin 9.1"})

    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    assert "Haemoglobin" not in response.text
