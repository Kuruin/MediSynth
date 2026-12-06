"""Supabase Storage, called with the signed-in user's own access token (spec #23 §5, §6.6).

The API never uses a service key for Storage: Storage checks its RLS policies on
``storage.objects`` as the user, so a Patient can only sign URLs inside their own prefix. The
browser then uploads to, or reads from, the signed URL the API returns.
"""

from urllib.parse import quote

import httpx

READ_URL_SECONDS = 300
"""Signed read URLs last 5 minutes (spec #23 §6.6)."""


class StorageError(Exception):
    """Storage refused or failed; ``status`` is its HTTP status."""

    def __init__(self, status: int) -> None:
        super().__init__(f"storage request failed with HTTP {status}")
        self.status = status


class Storage:
    def __init__(
        self,
        supabase_url: str,
        api_key: str | None = None,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base = f"{supabase_url.rstrip('/')}/storage/v1"
        self._api_key = api_key
        self._http = httpx.AsyncClient(base_url=self._base, transport=transport, timeout=10.0)

    def _headers(self, access_token: str, **extra: str) -> dict[str, str]:
        headers = {"Authorization": f"Bearer {access_token}", **extra}
        if self._api_key:
            headers["apikey"] = self._api_key
        return headers

    @staticmethod
    def _object(bucket: str, path: str) -> str:
        return f"{quote(bucket)}/{quote(path)}"

    async def signed_upload_url(self, access_token: str, bucket: str, path: str) -> str:
        """A URL the browser can PUT one file to, replacing any existing object at ``path``."""
        response = await self._http.post(
            f"/object/upload/sign/{self._object(bucket, path)}",
            headers=self._headers(access_token, **{"x-upsert": "true"}),
        )
        if response.is_error:
            raise StorageError(response.status_code)
        return self._base + str(response.json()["url"])

    async def signed_read_url(self, access_token: str, bucket: str, path: str) -> str:
        """A URL that serves the object for ``READ_URL_SECONDS``."""
        response = await self._http.post(
            f"/object/sign/{self._object(bucket, path)}",
            json={"expiresIn": READ_URL_SECONDS},
            headers=self._headers(access_token),
        )
        if response.is_error:
            raise StorageError(response.status_code)
        return self._base + str(response.json()["signedURL"])

    async def remove(self, access_token: str, bucket: str, path: str) -> None:
        """Delete the object if it exists."""
        response = await self._http.request(
            "DELETE",
            f"/object/{quote(bucket)}",
            json={"prefixes": [path]},
            headers=self._headers(access_token),
        )
        if response.is_error:
            raise StorageError(response.status_code)

    async def close(self) -> None:
        await self._http.aclose()
