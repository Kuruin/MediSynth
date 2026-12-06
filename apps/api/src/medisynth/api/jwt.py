"""Verify Supabase access tokens against the project's public signing keys (JWKS)."""

import asyncio
import time
from typing import Any
from uuid import UUID

import httpx
import jwt
from jwt import PyJWK, PyJWKSet

from medisynth.domain.auth import UserClaims

_ALGORITHMS = ["ES256", "RS256"]
_MIN_REFETCH_SECONDS = 30.0


class InvalidToken(Exception):
    """The token is missing, malformed, forged, expired or not a user token."""


class JwksVerifier:
    """Verifies tokens with keys from ``{supabase_url}/auth/v1/.well-known/jwks.json``.

    Keys are fetched lazily and cached; an unknown ``kid`` triggers a refetch (key rotation),
    at most once every 30 seconds.
    """

    def __init__(
        self,
        supabase_url: str,
        *,
        audience: str = "authenticated",
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        base = supabase_url.rstrip("/")
        self._jwks_url = f"{base}/auth/v1/.well-known/jwks.json"
        self._issuer = f"{base}/auth/v1"
        self._audience = audience
        self._transport = transport  # None: real network. Tests pass a mock transport.
        self._keys: dict[str, PyJWK] = {}
        self._fetched_at = 0.0
        self._lock = asyncio.Lock()

    async def verify(self, token: str) -> UserClaims:
        try:
            kid = jwt.get_unverified_header(token).get("kid")
        except jwt.PyJWTError as e:
            raise InvalidToken from e
        if not isinstance(kid, str):
            raise InvalidToken
        key = await self._key(kid)
        try:
            claims: dict[str, Any] = jwt.decode(
                token,
                key=key,
                algorithms=_ALGORITHMS,
                audience=self._audience,
                issuer=self._issuer,
                options={"require": ["exp", "sub", "aud", "iss", "role"]},
            )
        except jwt.PyJWTError as e:
            raise InvalidToken from e
        # Only user tokens: a service_role or anon key must never act as a user.
        if claims.get("role") != "authenticated":
            raise InvalidToken
        try:
            user_id = UUID(str(claims["sub"]))
        except ValueError as e:
            raise InvalidToken from e
        return UserClaims(user_id=user_id, raw=claims)

    async def _key(self, kid: str) -> PyJWK:
        if kid not in self._keys:
            async with self._lock:
                stale = time.monotonic() - self._fetched_at > _MIN_REFETCH_SECONDS
                if kid not in self._keys and stale:
                    await self._fetch()
        try:
            return self._keys[kid]
        except KeyError as e:
            raise InvalidToken from e

    async def _fetch(self) -> None:
        async with httpx.AsyncClient(timeout=5.0, transport=self._transport) as client:
            response = await client.get(self._jwks_url)
            response.raise_for_status()
        jwks = PyJWKSet.from_dict(response.json())
        self._keys = {k.key_id: k for k in jwks.keys if k.key_id}
        self._fetched_at = time.monotonic()
