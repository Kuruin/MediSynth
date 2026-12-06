"""Supabase Storage over HTTP, with the signed-in user's own access token, so the Storage
policies on ``storage.objects`` decide what the user may read and write (spec #23 §6.6).

The one exception is ``sign_service_download``, for a public endpoint with no user: it signs
with the project's secret key, and only after a SECURITY DEFINER function has named the object.
"""

from dataclasses import dataclass
from urllib.parse import quote

import httpx

DOWNLOAD_SECONDS = 300
_REMOVE_PAGE = 100


class StorageRefused(Exception):
    """Storage refused the request (e.g. a path outside the user's own prefix)."""

    def __init__(self, status: int) -> None:
        super().__init__(f"storage refused the request ({status})")
        self.status = status


@dataclass(frozen=True)
class SignedUpload:
    path: str
    """The object path inside the bucket, ``{patient_id}/{upload_id}``."""
    token: str
    """For supabase-js ``uploadToSignedUrl(path, token, file)``."""
    signed_url: str
    """The same, as one URL: ``PUT`` the file to it with its ``Content-Type``."""


class Storage:
    def __init__(
        self,
        supabase_url: str,
        api_key: str,
        *,
        secret_key: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base = f"{supabase_url.rstrip('/')}/storage/v1"
        self._api_key = api_key
        self._secret_key = secret_key
        self._http = httpx.AsyncClient(timeout=10.0, transport=transport)

    async def sign_upload(
        self, bucket: str, path: str, access_token: str, *, upsert: bool = False
    ) -> SignedUpload:
        """A signed URL to upload one object, valid for 2 hours (Storage's fixed expiry).

        Storage checks the user's insert (and, with ``upsert``, update) policies when signing.
        """
        headers = {"Authorization": f"Bearer {access_token}", "apikey": self._api_key}
        if upsert:
            headers["x-upsert"] = "true"
        response = await self._http.post(
            f"{self._base}/object/upload/sign/{bucket}/{quote(path)}", headers=headers
        )
        if response.is_error:
            raise StorageRefused(response.status_code)
        relative: str = response.json()["url"]
        token = httpx.URL(relative).params.get("token")
        if token is None:  # pragma: no cover - Storage always returns one
            raise StorageRefused(response.status_code)
        return SignedUpload(path=path, token=token, signed_url=f"{self._base}{relative}")

    async def download(self, bucket: str, path: str, access_token: str) -> bytes:
        """The object's bytes. The worker passes the project's secret key as the token.

        Raises ``StorageRefused`` (404 when the object does not exist).
        """
        response = await self._http.get(
            f"{self._base}/object/authenticated/{bucket}/{quote(path)}",
            headers={"Authorization": f"Bearer {access_token}", "apikey": access_token},
            timeout=60.0,
        )
        if response.is_error:
            raise StorageRefused(response.status_code)
        return response.content

    async def sign_download(self, bucket: str, path: str, access_token: str) -> str:
        """A URL serving the object for ``DOWNLOAD_SECONDS`` (spec #23 §6.6: 5 minutes).

        Storage checks the user's select policy when signing.
        """
        return await self._sign(bucket, path, access_token, self._api_key)

    @property
    def can_sign_as_service(self) -> bool:
        return self._secret_key is not None

    async def sign_service_download(self, bucket: str, path: str) -> str:
        """Like ``sign_download``, but with the secret key, which bypasses Storage policies.

        Only for an object a SECURITY DEFINER function has just allowed (the public Emergency
        card photo); never for a path taken from a request.
        """
        if self._secret_key is None:
            raise StorageRefused(503)
        return await self._sign(bucket, path, self._secret_key, self._secret_key)

    async def _sign(self, bucket: str, path: str, bearer: str, api_key: str) -> str:
        response = await self._http.post(
            f"{self._base}/object/sign/{bucket}/{quote(path)}",
            json={"expiresIn": DOWNLOAD_SECONDS},
            headers={"Authorization": f"Bearer {bearer}", "apikey": api_key},
        )
        if response.is_error:
            raise StorageRefused(response.status_code)
        return f"{self._base}{response.json()['signedURL']}"

    async def remove(self, bucket: str, path: str, access_token: str) -> None:
        """Delete the object if it exists (the user's delete policy decides)."""
        response = await self._http.request(
            "DELETE",
            f"{self._base}/object/{bucket}",
            json={"prefixes": [path]},
            headers={"Authorization": f"Bearer {access_token}", "apikey": self._api_key},
        )
        if response.is_error:
            raise StorageRefused(response.status_code)

    async def remove_folder(self, bucket: str, folder: str, access_token: str) -> None:
        """Delete every object directly inside ``folder`` (e.g. a Patient's ``{patient_id}``),
        page by page until none is left. The worker passes the project's secret key."""
        headers = {"Authorization": f"Bearer {access_token}", "apikey": self._api_key}
        while True:
            listed = await self._http.post(
                f"{self._base}/object/list/{bucket}",
                json={"prefix": f"{folder}/", "limit": _REMOVE_PAGE, "offset": 0},
                headers=headers,
            )
            if listed.is_error:
                raise StorageRefused(listed.status_code)
            entries: list[dict[str, object]] = listed.json()
            # Objects have an id; a "folder" entry (a deeper prefix) has none.
            names = [f"{folder}/{e['name']}" for e in entries if e.get("id") is not None]
            if not names:
                return
            removed = await self._http.request(
                "DELETE", f"{self._base}/object/{bucket}", json={"prefixes": names}, headers=headers
            )
            if removed.is_error:
                raise StorageRefused(removed.status_code)

    async def close(self) -> None:
        await self._http.aclose()
