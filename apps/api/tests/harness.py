"""Test harness: act as Patient A, Patient B, a Doctor or ``anon`` against local Supabase.

Every test run creates its own fresh auth users (unique emails) and deletes them at the end,
so concurrent runs against one shared local stack never see each other's data. Scope any rows
a test creates to these users (or to uniquely named objects) and the isolation holds.

Which stack: the one ``supabase status`` reports for this checkout (it reads
``supabase/config.jsonc``), unless ``SUPABASE_API_URL``, ``SUPABASE_DB_URL``,
``SUPABASE_SECRET_KEY``, ``SUPABASE_PUBLISHABLE_KEY`` and ``SUPABASE_MAILPIT_URL`` are all set.
"""

import asyncio
import base64
import hashlib
import json
import os
import re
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
from medisynth.auth_admin import AuthAdmin
from medisynth.db.session import Database, create_engine
from medisynth.domain.auth import UserClaims
from medisynth.extraction import Extractor
from medisynth.settings import Settings, WorkerSettings
from medisynth.storage import Storage
from medisynth.worker.deletion import Deleter
from medisynth.worker.processing import Processor

REPO_ROOT = Path(__file__).resolve().parents[3]
API_ROLE = "medisynth_api"
API_ROLE_LOCAL_PASSWORD = "medisynth-api-local"  # set by supabase/seed.sql, local only
WORKER_ROLE = "medisynth_worker"
WORKER_ROLE_LOCAL_PASSWORD = "medisynth-worker-local"  # set by supabase/seed.sql, local only


@dataclass(frozen=True)
class LocalSupabase:
    api_url: str
    db_url: str  # as `postgres`: setup and teardown only, never for the code under test
    secret_key: str
    publishable_key: str
    mailpit_url: str  # the stack's mail catcher: every email local Auth sends lands here

    @classmethod
    def discover(cls) -> "LocalSupabase":
        names = ("API_URL", "DB_URL", "SECRET_KEY", "PUBLISHABLE_KEY", "MAILPIT_URL")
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
            mailpit_url=status["MAILPIT_URL"],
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
            supabase_publishable_key=self.publishable_key,
            supabase_secret_key=self.secret_key,
            mailpit_url=self.mailpit_url,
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
        self.auth = EmailAuth(self._http, supabase.publishable_key)
        self.mailbox = Mailbox(supabase.mailpit_url)

    @asynccontextmanager
    async def session_as(self, actor: Actor) -> AsyncGenerator[AsyncSession]:
        """A per-request session (the API's own) as this actor: one transaction, RLS on."""
        if actor.claims is None:
            async with self.api_db.as_anon() as session:
                yield session
        else:
            async with self.api_db.as_user(actor.claims) as session:
                yield session

    def worker_settings(self) -> WorkerSettings:
        """Settings for a worker under test, pointed at this stack."""
        return WorkerSettings(
            worker_database_url=self.supabase.asyncpg_url(WORKER_ROLE, WORKER_ROLE_LOCAL_PASSWORD),
            supabase_url=self.supabase.api_url,
            supabase_secret_key=self.supabase.secret_key,
        )

    @asynccontextmanager
    async def processor(self, extractor: Extractor) -> AsyncGenerator[Processor]:
        """The worker's processing step against this stack, as the worker role."""
        settings = self.worker_settings()
        db = Database(create_engine(settings.worker_database_url))
        storage = Storage(settings.supabase_url, settings.supabase_secret_key)
        try:
            yield Processor(
                db=db,
                storage=storage,
                storage_key=settings.supabase_secret_key,
                extractor=extractor,
            )
        finally:
            await storage.close()
            await db.dispose()

    @asynccontextmanager
    async def deleter(
        self, *, transport: httpx.AsyncBaseTransport | None = None
    ) -> AsyncGenerator[Deleter]:
        """The worker's deletion jobs against this stack, as the worker role. A ``transport``
        replaces the real Storage (e.g. to make it fail)."""
        settings = self.worker_settings()
        db = Database(create_engine(settings.worker_database_url))
        storage = Storage(settings.supabase_url, settings.supabase_secret_key, transport=transport)
        auth = AuthAdmin(settings.supabase_url, settings.supabase_secret_key)
        try:
            yield Deleter(
                db=db, storage=storage, storage_key=settings.supabase_secret_key, auth=auth
            )
        finally:
            await auth.close()
            await storage.close()
            await db.dispose()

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

    async def delete_user_by_email(self, email: str) -> None:
        """Delete the auth user a test signed up with this email, if any."""
        async with self.admin_engine.connect() as conn:
            found = await conn.execute(
                text("select id::text from auth.users where email = :email"), {"email": email}
            )
            user_id = found.scalar_one_or_none()
        if user_id is not None:
            await self.delete_user(Actor(name=email, user_id=user_id))

    async def admin_execute(self, sql: str, params: dict[str, object] | None = None) -> None:
        """Run setup SQL as `postgres` (committed). For fixtures only."""
        async with self.admin_engine.begin() as conn:
            await conn.execute(text(sql), params or {})

    async def admin_scalar(self, sql: str, params: dict[str, object] | None = None) -> object:
        """Like ``admin_execute``, returning the first column of the first row."""
        async with self.admin_engine.begin() as conn:
            return (await conn.execute(text(sql), params or {})).scalar()

    async def close(self) -> None:
        await self._http.aclose()
        await self.mailbox.close()
        await self.api_db.dispose()
        await self.admin_engine.dispose()


class AuthError(Exception):
    """Supabase Auth refused the request (e.g. a wrong or expired code)."""


@dataclass(frozen=True)
class AuthSession:
    access_token: str


@dataclass(frozen=True)
class Pkce:
    """The PKCE verifier supabase-js keeps in the browser while a magic link is in flight."""

    verifier: str

    @property
    def challenge(self) -> str:
        digest = hashlib.sha256(self.verifier.encode()).digest()
        return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


class EmailAuth:
    """Email sign-in against Supabase Auth over HTTP, the way the web app's supabase-js does."""

    def __init__(self, http: httpx.AsyncClient, publishable_key: str) -> None:
        self._http = http
        self._headers = {"apikey": publishable_key}

    async def request_email_sign_in(self, email: str, *, redirect_to: str) -> Pkce:
        """Ask Auth to email a one-time code and a magic link (signing a new visitor up)."""
        pkce = Pkce(secrets.token_urlsafe(48))
        response = await self._http.post(
            "/otp",
            params={"redirect_to": redirect_to},
            headers=self._headers,
            json={
                "email": email,
                "create_user": True,
                "code_challenge": pkce.challenge,
                "code_challenge_method": "s256",
            },
        )
        _raise_for_auth(response)
        return pkce

    async def verify_code(self, email: str, code: str) -> AuthSession:
        response = await self._http.post(
            "/verify", headers=self._headers, json={"type": "email", "email": email, "token": code}
        )
        _raise_for_auth(response)
        return AuthSession(access_token=response.json()["access_token"])

    async def open_link(self, link: str) -> str:
        """Open a magic link as a browser would; return where Auth redirects it."""
        response = await self._http.get(link, follow_redirects=False)
        if response.status_code not in (302, 303):
            raise AuthError(f"{response.status_code}: {response.text}")
        return response.headers["location"]

    async def exchange_code(self, code: str, pkce: Pkce) -> AuthSession:
        response = await self._http.post(
            "/token",
            params={"grant_type": "pkce"},
            headers=self._headers,
            json={"auth_code": code, "code_verifier": pkce.verifier},
        )
        _raise_for_auth(response)
        return AuthSession(access_token=response.json()["access_token"])


def _raise_for_auth(response: httpx.Response) -> None:
    if response.is_error:
        raise AuthError(f"{response.status_code}: {response.text}")


@dataclass(frozen=True)
class SignInEmail:
    code: str
    link: str


@dataclass(frozen=True)
class Email:
    sender: str
    subject: str
    text: str
    html: str


class Mailbox:
    """The emails local Supabase Auth sent, read from the stack's Mailpit."""

    def __init__(self, mailpit_url: str) -> None:
        self._http = httpx.AsyncClient(base_url=mailpit_url, timeout=10.0)

    async def latest(self, to: str) -> SignInEmail:
        """The newest sign-in email to this address, waiting up to 10 s for it to arrive."""
        return _parse_sign_in_email((await self.message(to)).text)

    async def message(self, to: str) -> "Email":
        """The newest email of any kind to this address, waiting up to 10 s for it to arrive."""
        async with asyncio.timeout(10):
            while True:
                found = await self._http.get("/api/v1/search", params={"query": f'to:"{to}"'})
                found.raise_for_status()
                messages = found.json()["messages"]
                if messages:
                    message = await self._http.get(f"/api/v1/message/{messages[0]['ID']}")
                    message.raise_for_status()
                    body = message.json()
                    return Email(
                        sender=body["From"]["Address"],
                        subject=body["Subject"],
                        text=body["Text"],
                        html=body["HTML"],
                    )
                await asyncio.sleep(0.2)

    async def count(self, to: str) -> int:
        """How many emails this address has received so far (no waiting)."""
        found = await self._http.get("/api/v1/search", params={"query": f'to:"{to}"'})
        found.raise_for_status()
        return int(found.json()["messages_count"])

    async def close(self) -> None:
        await self._http.aclose()


def _parse_sign_in_email(body: str) -> SignInEmail:
    code = re.search(r"\b(\d{6})\b", body)
    link = re.search(r"(https?://[^\s\"'<>()\]]+/auth/v1/verify[^\s\"'<>()\]]+)", body)
    if code is None or link is None:
        raise AssertionError(f"sign-in email lacks a code or a link:\n{body}")
    return SignInEmail(code=code.group(1), link=link.group(1))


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
