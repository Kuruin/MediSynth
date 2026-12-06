"""Shared fixtures. Tests needing the database get them by name; see tests/harness.py.

- ``client``: the API over ASGI, pointed at local Supabase (no network for /health).
- ``harness``: per-request sessions as any actor, plus admin setup helpers.
- ``actors``: Patient A, Patient B, a Doctor (fresh auth users per run) and ``anon``.
- ``probe``: a throwaway owner-only RLS table.
"""

import asyncio
import sys
from collections.abc import AsyncGenerator, Callable

import pytest
from httpx import ASGITransport, AsyncClient

from medisynth.api import create_app
from tests.harness import Actors, Harness, LocalSupabase, ProbeTable, probe_table

if sys.platform == "win32":

    def pytest_asyncio_loop_factories(
        config: pytest.Config, item: pytest.Item
    ) -> dict[str, Callable[[], asyncio.AbstractEventLoop]]:
        # The worker's queue (procrastinate) uses psycopg, whose async connections can't run
        # on Windows' default proactor loop.
        return {"selector": asyncio.SelectorEventLoop}


@pytest.fixture(scope="session")
def local_supabase() -> LocalSupabase:
    return LocalSupabase.discover()


@pytest.fixture(scope="session")
async def harness(local_supabase: LocalSupabase) -> AsyncGenerator[Harness]:
    h = Harness(local_supabase)
    yield h
    await h.close()


@pytest.fixture(scope="session")
async def actors(harness: Harness) -> AsyncGenerator[Actors]:
    created = Actors(
        patient_a=await harness.create_user("patient_a"),
        patient_b=await harness.create_user("patient_b"),
        doctor=await harness.create_user("doctor"),
    )
    yield created
    for actor in (created.patient_a, created.patient_b, created.doctor):
        await harness.delete_user(actor)


@pytest.fixture
async def probe(harness: Harness, actors: Actors) -> AsyncGenerator[ProbeTable]:
    async with probe_table(harness, actors) as table:
        yield table


@pytest.fixture
async def client(request: pytest.FixtureRequest) -> AsyncGenerator[AsyncClient]:
    # Point the app at the local stack when the test uses it (any harness fixture); tests that
    # need no database (e.g. /health) run without a stack.
    settings = None
    if "local_supabase" in request.fixturenames:
        local: LocalSupabase = request.getfixturevalue("local_supabase")
        settings = local.api_settings()
    app = create_app(settings)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
