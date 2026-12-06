"""The per-request database session (spec §5, ADR 0003).

Every transaction that touches patient data runs as the user: ``set local role authenticated``
plus ``request.jwt.claims``, so Postgres row-level security applies to every query. Public
endpoints run as ``anon`` and may only call the SECURITY DEFINER functions granted to it.
Both settings are transaction-local, so a pooled connection never leaks one user's identity.
"""

import json
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from medisynth.domain.auth import UserClaims

_SET_CLAIMS = text("select set_config('request.jwt.claims', :claims, true)")


def create_engine(database_url: str) -> AsyncEngine:
    """Engine for a connecting role (the API's ``medisynth_api`` or the worker's
    ``medisynth_worker``: no BYPASSRLS).

    ``hide_parameters`` keeps bound values (possibly patient data) out of error messages and
    so out of logged tracebacks (spec §10)."""
    return create_async_engine(database_url, pool_pre_ping=True, hide_parameters=True)


class Database:
    def __init__(self, engine: AsyncEngine) -> None:
        self.engine = engine
        self._sessions = async_sessionmaker(engine, expire_on_commit=False)

    @asynccontextmanager
    async def as_user(self, claims: UserClaims) -> AsyncGenerator[AsyncSession]:
        """One transaction as the signed-in user. Commits on success, rolls back on error."""
        async with self._sessions() as session, session.begin():
            await session.execute(text("set local role authenticated"))
            await session.execute(_SET_CLAIMS, {"claims": json.dumps(claims.raw)})
            yield session

    @asynccontextmanager
    async def as_anon(self) -> AsyncGenerator[AsyncSession]:
        """One transaction as ``anon`` (public endpoints: Share link, Emergency card)."""
        async with self._sessions() as session, session.begin():
            await session.execute(text("set local role anon"))
            await session.execute(_SET_CLAIMS, {"claims": json.dumps({"role": "anon"})})
            yield session

    @asynccontextmanager
    async def as_worker(self) -> AsyncGenerator[AsyncSession]:
        """One transaction as the connecting role itself: the worker's ``medisynth_worker``,
        whose own grants and policies decide what it may touch (spec §8)."""
        async with self._sessions() as session, session.begin():
            yield session

    async def dispose(self) -> None:
        await self.engine.dispose()
