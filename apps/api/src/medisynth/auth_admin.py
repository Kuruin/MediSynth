"""Supabase Auth's admin API, with the project's secret key. Only the worker uses it, to delete
the auth user at the end of ``delete_account``."""

from uuid import UUID

import httpx


class AuthAdminRefused(Exception):
    def __init__(self, status: int) -> None:
        super().__init__(f"auth admin refused the request ({status})")
        self.status = status


class AuthAdmin:
    def __init__(
        self,
        supabase_url: str,
        secret_key: str,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base = f"{supabase_url.rstrip('/')}/auth/v1/admin"
        self._headers = {"apikey": secret_key, "Authorization": f"Bearer {secret_key}"}
        self._http = httpx.AsyncClient(timeout=10.0, transport=transport)

    async def delete_user(self, user_id: UUID) -> None:
        """Delete the auth user (their sessions and identities go too). Already gone is fine."""
        response = await self._http.delete(f"{self._base}/users/{user_id}", headers=self._headers)
        if response.is_error and response.status_code != 404:
            raise AuthAdminRefused(response.status_code)

    async def close(self) -> None:
        await self._http.aclose()
