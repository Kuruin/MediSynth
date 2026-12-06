"""Deletion jobs (spec #23 §8): ``delete_upload`` and ``delete_account``.

Each one, in this order: writes its Access log row (committed, so it survives whatever comes
next), removes the Storage objects with the secret key, then deletes the rows, whose foreign
keys cascade to everything derived from them. Every step can be repeated, so a failed job is
simply retried from the start.
"""

import logging
from dataclasses import dataclass
from uuid import UUID

from medisynth.auth_admin import AuthAdmin, AuthAdminRefused
from medisynth.db.deletion import (
    delete_account_rows,
    delete_upload_rows,
    log_account_deletion,
    log_upload_deletion,
)
from medisynth.db.emergency_card import PHOTO_BUCKET
from medisynth.db.session import Database
from medisynth.domain.uploads import UPLOADS_BUCKET
from medisynth.storage import Storage, StorageRefused

logger = logging.getLogger(__name__)

PATIENT_BUCKETS = (UPLOADS_BUCKET, PHOTO_BUCKET)
"""Every bucket holding a Patient's objects, each under the folder ``{patient_id}``. A new
bucket of patient files must be added here so account deletion empties it."""


class DeletionFailed(Exception):
    """A deletion step failed with a safe code. Raised so the queue retries the job."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass
class Deleter:
    db: Database
    """As the worker role (``medisynth_worker``)."""
    storage: Storage
    storage_key: str
    """The project's secret key, for removing objects from Storage."""
    auth: AuthAdmin
    """For deleting the auth user at the end of ``delete_account``."""

    async def delete_upload(self, upload_id: UUID) -> None:
        """Delete an Upload its Patient asked to delete: log, file, then rows."""
        async with self.db.as_worker() as session:
            path = await log_upload_deletion(session, upload_id)
        if path is None:
            logger.info("delete_upload: nothing to delete", extra={"upload_id": str(upload_id)})
            return
        try:
            await self.storage.remove(UPLOADS_BUCKET, path, self.storage_key)
        except StorageRefused as e:
            logger.warning(
                "delete_upload failed",
                extra={"upload_id": str(upload_id), "error": "storage_error", "status": e.status},
            )
            raise DeletionFailed("storage_error") from None
        async with self.db.as_worker() as session:
            await delete_upload_rows(session, upload_id)

    async def delete_account(self, user_id: UUID) -> None:
        """Delete an account its Patient asked to delete: log (if somehow not yet), every
        Storage object, any rows left, then the auth user. The request already deleted the
        profile, and with it every row keyed on the Patient."""
        async with self.db.as_worker() as session:
            pending = await log_account_deletion(session, user_id)
        if not pending:
            logger.info("delete_account: nothing to delete", extra={"user_id": str(user_id)})
            return
        try:
            for bucket in PATIENT_BUCKETS:
                await self.storage.remove_folder(bucket, str(user_id), self.storage_key)
        except StorageRefused as e:
            logger.warning(
                "delete_account failed",
                extra={"user_id": str(user_id), "error": "storage_error", "status": e.status},
            )
            raise DeletionFailed("storage_error") from None
        async with self.db.as_worker() as session:
            await delete_account_rows(session, user_id)
        try:
            await self.auth.delete_user(user_id)
        except AuthAdminRefused as e:
            logger.warning(
                "delete_account failed",
                extra={"user_id": str(user_id), "error": "auth_error", "status": e.status},
            )
            raise DeletionFailed("auth_error") from None
