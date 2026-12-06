"""Test harness: act as Patient A, Patient B, a Doctor or ``anon`` against local Supabase.

Every test run creates its own fresh auth users (unique emails) and deletes them at the end,
so concurrent runs against one shared local stack never see each other's data. Scope any rows
a test creates to these users (or to uniquely named objects) and the isolation holds.

Which stack: the one ``supabase status`` reports for this checkout (it reads
``supabase/config.jsonc``), unless ``SUPABASE_API_URL``, ``SUPABASE_DB_URL``,
``SUPABASE_SECRET_KEY`` and ``SUPABASE_PUBLISHABLE_KEY`` are all set.
"""

import json
import os
import secrets
import shutil
import subprocess
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from uuid import uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine

from medisynth.api.jwt import JwksVerifier
from medisynth.db.session import Database, create_engine
from medisynth.domain.auth import UserClaims
from medisynth.settings import Settings

REPO_ROOT = Path(__file__).resolve().parents[3]
API_ROLE = "medisynth_api"
API_ROLE_LOCAL_PASSWORD = "medisynth-api-local"  # set by supabase/seed.sql, local only


@dataclass(frozen=True)
class LocalSupabase:
    api_url: str
    db_url: str  # as `postgres`: setup and teardown only, never for the code under test
    secret_key: str
    publishable_key: str

    @classmethod
    def discover(cls) -> "LocalSupabase":
        names = ("API_URL", "DB_URL", "SECRET_KEY", "PUBLISHABLE_KEY")
        env = {n: os.environ.get(f"SUPABASE_{n}") for n in names}
        if all(env.values()):
            status = {n: v for n, v in env.items() if v}
        else:
            status = _supabase_status()
        return cls(
            api_url=status["API_URL"],
            db_url=status["DB_URL"],
            secret_key=status["SECRET_KEY"],
            publishable_key=status["PUBLISHABLE_KEY"],
        )

    def asyncpg_url(self, user: str, password: str) -> str:
        parts = urlsplit(self.db_url)
        netloc = f"{user}:{password}@{parts.hostname}:{parts.port}"
        return urlunsplit(("postgresql+asyncpg", netloc, parts.path, "", ""))

    def api_settings(self) -> Settings:
        """Settings for an app under test, pointed at this stack."""
        return Settings(
            database_url=self.asyncpg_url(API_ROLE, API_ROLE_LOCAL_PASSWORD),
            supabase_url=self.api_url,
        )


def _supabase_status() -> dict[str, str]:
    npx = shutil.which("npx")
    if npx is None:
        raise RuntimeError("npx not found: install Node, or set the SUPABASE_* env vars")
    result = subprocess.run(  # noqa: S603 - fixed arguments
        [npx, "supabase", "status", "-o", "json"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(
            "Local Supabase is not running. Start it from the repo root with "
            f"`npx supabase start`.\n{result.stderr}"
        )
    return json.loads(result.stdout[result.stdout.index("{") :])


@dataclass(frozen=True)
class Actor:
    """Someone the tests act as. ``anon`` has no user, token or claims."""

    name: str
    user_id: str | None = None
    email: str | None = None
    access_token: str | None = None
    claims: UserClaims | None = None

    @property
    def headers(self) -> dict[str, str]:
        """HTTP headers for calling the API as this actor."""
        if self.access_token is None:
            return {}
        return {"Authorization": f"Bearer {self.access_token}"}


ANON = Actor(name="anon")


@dataclass(frozen=True)
class Actors:
    patient_a: Actor
    patient_b: Actor
    doctor: Actor
    anon: Actor = ANON


class Harness:
    def __init__(self, supabase: LocalSupabase) -> None:
        self.supabase = supabase
        self.settings = supabase.api_settings()
        # The code under test connects as medisynth_api, exactly like the API.
        self.api_db = Database(create_engine(self.settings.database_url))
        # Superuser-ish engine for test setup and teardown. Bypasses RLS: never assert with it.
        self.admin_engine: AsyncEngine = create_async_engine(
            supabase.asyncpg_url("postgres", "postgres")
        )
        self._verifier = JwksVerifier(supabase.api_url)
        self._http = httpx.AsyncClient(base_url=f"{supabase.api_url}/auth/v1", timeout=10.0)

    @asynccontextmanager
    async def session_as(self, actor: Actor) -> AsyncGenerator[AsyncSession]:
        """A per-request session (the API's own) as this actor: one transaction, RLS on."""
        if actor.claims is None:
            async with self.api_db.as_anon() as session:
                yield session
        else:
            async with self.api_db.as_user(actor.claims) as session:
                yield session

    async def create_user(self, name: str) -> Actor:
        """A fresh, confirmed auth user with a real access token from local Supabase Auth."""
        email = f"{name.replace('_', '-')}-{uuid4().hex[:12]}@test.medisynth.local"
        password = secrets.token_urlsafe(24)
        admin = {
            "apikey": self.supabase.secret_key,
            "Authorization": f"Bearer {self.supabase.secret_key}",
        }
        created = await self._http.post(
            "/admin/users",
            headers=admin,
            json={"email": email, "password": password, "email_confirm": True},
        )
        created.raise_for_status()
        signed_in = await self._http.post(
            "/token",
            params={"grant_type": "password"},
            headers={"apikey": self.supabase.publishable_key},
            json={"email": email, "password": password},
        )
        signed_in.raise_for_status()
        token: str = signed_in.json()["access_token"]
        claims = await self._verifier.verify(token)
        return Actor(
            name=name, user_id=str(claims.user_id), email=email, access_token=token, claims=claims
        )

    async def delete_user(self, actor: Actor) -> None:
        if actor.user_id is None:
            return
        admin = {
            "apikey": self.supabase.secret_key,
            "Authorization": f"Bearer {self.supabase.secret_key}",
        }
        response = await self._http.delete(f"/admin/users/{actor.user_id}", headers=admin)
        if response.status_code != 404:
            response.raise_for_status()

    async def admin_execute(self, sql: str, params: dict[str, object] | None = None) -> None:
        """Run setup SQL as `postgres` (committed). For fixtures only."""
        async with self.admin_engine.begin() as conn:
            await conn.execute(text(sql), params or {})

    async def close(self) -> None:
        await self._http.aclose()
        await self.api_db.dispose()
        await self.admin_engine.dispose()


@dataclass(frozen=True)
class ProbeTable:
    """A throwaway table with an owner-only RLS policy, for testing the session itself."""

    name: str


@asynccontextmanager
async def probe_table(harness: Harness, actors: Actors) -> AsyncGenerator[ProbeTable]:
    name = f"public.rls_probe_{uuid4().hex[:12]}"
    for statement in (
        f"create table {name} (id bigint generated always as identity primary key,"
        " owner uuid not null)",
        f"alter table {name} enable row level security",
        f"grant select, insert on {name} to authenticated, anon",
        f"create policy owner_only on {name} for all to authenticated"
        " using (owner = auth.uid()) with check (owner = auth.uid())",
    ):
        await harness.admin_execute(statement)
    try:
        # One row per Patient; the Doctor owns none.
        for actor in (actors.patient_a, actors.patient_b):
            await harness.admin_execute(
                f"insert into {name} (owner) values (cast(:owner as uuid))",  # noqa: S608
                {"owner": actor.user_id},
            )
        yield ProbeTable(name=name)
    finally:
        await harness.admin_execute(f"drop table if exists {name}")
