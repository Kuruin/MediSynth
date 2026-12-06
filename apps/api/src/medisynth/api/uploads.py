"""``/uploads``: a Patient uploads a report (spec #23 stories 7-9, §7).

1. ``POST /uploads`` with the file's SHA-256, size and type creates the Upload as
   ``awaiting_file`` and returns a signed upload URL (409 if the same file was uploaded before).
2. The browser sends the file straight to Storage with that URL.
3. ``POST /uploads/{id}/complete`` checks the file is there, sets ``queued`` and queues the
   ``process_upload`` job in the same transaction (the worker then sets ``processing`` and
   ``processed`` or ``failed``).
4. ``POST /uploads/{id}/retry`` queues a ``failed`` Upload again.
5. ``DELETE /uploads/{id}`` hides the Upload and queues ``delete_upload``, which logs
   ``upload.delete`` and then removes the file and every row derived from it.

``GET /uploads/{id}/file-url`` opens the original file (story 11) with a 5-minute signed URL.
"""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Response, status
from pydantic import BaseModel, Field, StringConstraints

from medisynth.api.deps import (
    PATIENTS_ONLY,
    AccessToken,
    AppDatabase,
    ConsentedPatient,
    Origin,
    StorageClient,
    UserSession,
)
from medisynth.api.problems import Problem
from medisynth.db.access_log import write_access_log
from medisynth.db.uploads import (
    DuplicateUpload,
    FileMissing,
    NotFailed,
    complete_upload,
    create_upload,
    get_upload,
    list_uploads,
    request_deletion,
    retry_upload,
)
from medisynth.domain.access_log import AccessLogEntry
from medisynth.domain.uploads import (
    MAX_UPLOAD_BYTES,
    UPLOADS_BUCKET,
    MimeType,
    NewUpload,
    Upload,
    UploadStatus,
)
from medisynth.storage import DOWNLOAD_SECONDS, StorageRefused

router = APIRouter(tags=["uploads"], dependencies=PATIENTS_ONLY)

DUPLICATE = "https://medisynth.app/problems/duplicate-upload"
FILE_MISSING = "https://medisynth.app/problems/upload-file-missing"
NOT_FAILED = "https://medisynth.app/problems/upload-not-failed"
BEING_DELETED = "https://medisynth.app/problems/upload-being-deleted"


class UploadRequest(BaseModel):
    sha256: Annotated[str, StringConstraints(to_lower=True, pattern=r"^[0-9a-fA-F]{64}$")]
    """Hex SHA-256 of the file: an exact duplicate of an earlier Upload is refused."""
    size_bytes: Annotated[int, Field(ge=1, le=MAX_UPLOAD_BYTES)]
    """At most 20 MiB."""
    mime_type: MimeType
    """PDF, JPEG or PNG only."""


class UploadOut(BaseModel):
    id: UUID
    status: UploadStatus
    """``awaiting_file`` until the file reaches Storage, then ``queued``, ``processing``,
    ``processed`` or ``failed``."""
    mime_type: MimeType
    size_bytes: int
    error: str | None
    """A safe error code when ``failed``."""
    created_at: datetime
    processed_at: datetime | None


class SignedUploadOut(BaseModel):
    bucket: str
    path: str
    token: str
    """For supabase-js ``storage.from(bucket).uploadToSignedUrl(path, token, file)``."""
    signed_url: str
    """Or ``PUT`` the file here with its ``Content-Type``. Valid for 2 hours."""


class CreatedUpload(BaseModel):
    upload: UploadOut
    signed_upload: SignedUploadOut


def _out(upload: Upload) -> UploadOut:
    return UploadOut(
        id=upload.id,
        status=upload.status,
        mime_type=upload.mime_type,
        size_bytes=upload.size_bytes,
        error=upload.error,
        created_at=upload.created_at,
        processed_at=upload.processed_at,
    )


def _not_found() -> Problem:
    return Problem(404, detail="No such upload")


@router.post(
    "/uploads",
    status_code=status.HTTP_201_CREATED,
    responses={
        200: {"description": "This file's earlier Upload never received it: send it again"},
        409: {
            "description": "Already uploaded (the same file is an earlier Upload), or that"
            " earlier Upload is still being deleted"
        },
    },
)
async def start_upload(
    body: UploadRequest,
    patient: ConsentedPatient,
    db: AppDatabase,
    token: AccessToken,
    storage: StorageClient,
    origin: Origin,
    response: Response,
) -> CreatedUpload:
    new = NewUpload(sha256=body.sha256, mime_type=body.mime_type, size_bytes=body.size_bytes)
    # Commit before signing: Storage checks the Upload exists in its own connection.
    try:
        async with db.as_user(patient) as session:
            upload = await create_upload(session, patient.user_id, new, origin)
        retry = False
    except DuplicateUpload as e:
        if e.existing.status == "deleting":
            raise Problem(
                409,
                type=BEING_DELETED,
                detail="This file is being deleted. Try again in a minute.",
            ) from e
        if e.existing.status != "awaiting_file":
            raise Problem(
                409, type=DUPLICATE, detail="Already uploaded", upload_id=str(e.existing.id)
            ) from e
        # The file of an earlier attempt never arrived: let the browser send it again.
        upload, retry = e.existing, True
        response.status_code = status.HTTP_200_OK
    try:
        signed = await storage.sign_upload(UPLOADS_BUCKET, upload.storage_path, token, upsert=retry)
    except StorageRefused as e:
        raise Problem(502, detail="Storage did not issue an upload URL") from e
    return CreatedUpload(
        upload=_out(upload),
        signed_upload=SignedUploadOut(
            bucket=UPLOADS_BUCKET,
            path=signed.path,
            token=signed.token,
            signed_url=signed.signed_url,
        ),
    )


@router.post(
    "/uploads/{upload_id}/complete",
    responses={
        404: {"description": "No such Upload"},
        409: {"description": "The file is not in Storage yet"},
    },
)
async def finish_upload(
    upload_id: UUID, patient: ConsentedPatient, session: UserSession
) -> UploadOut:
    try:
        upload = await complete_upload(session, upload_id)
    except FileMissing as e:
        raise Problem(409, type=FILE_MISSING, detail="The file has not been uploaded yet") from e
    if upload is None:
        raise _not_found()
    return _out(upload)


@router.post(
    "/uploads/{upload_id}/retry",
    responses={
        404: {"description": "No such Upload"},
        409: {"description": "The Upload has not failed"},
    },
)
async def retry_failed_upload(
    upload_id: UUID, patient: ConsentedPatient, session: UserSession
) -> UploadOut:
    """Process a ``failed`` Upload again: it goes back to ``queued``."""
    try:
        upload = await retry_upload(session, upload_id)
    except NotFailed as e:
        raise Problem(409, type=NOT_FAILED, detail="Only a failed upload can be retried") from e
    if upload is None:
        raise _not_found()
    return _out(upload)


@router.get("/uploads")
async def get_uploads(patient: ConsentedPatient, session: UserSession) -> list[UploadOut]:
    """The Patient's own Uploads, newest first."""
    return [_out(u) for u in await list_uploads(session)]


@router.get("/uploads/{upload_id}", responses={404: {"description": "No such Upload"}})
async def get_one_upload(
    upload_id: UUID, patient: ConsentedPatient, session: UserSession
) -> UploadOut:
    upload = await get_upload(session, upload_id)
    if upload is None:
        raise _not_found()
    return _out(upload)


@router.delete(
    "/uploads/{upload_id}",
    status_code=status.HTTP_202_ACCEPTED,
    responses={404: {"description": "No such Upload"}},
)
async def delete_upload(upload_id: UUID, session: UserSession) -> None:
    """Permanently delete the Upload's file and everything derived from it (Reports, Findings,
    Corrections). The Upload disappears at once; a background job does the deleting.

    Not consent-gated: a Patient can always delete their data.
    """
    if not await request_deletion(session, upload_id):
        raise _not_found()


class FileUrlOut(BaseModel):
    url: str
    """Serves the original file inline (PDF or image), for ``expires_in`` seconds."""
    mime_type: MimeType
    expires_in: int


@router.get(
    "/uploads/{upload_id}/file-url",
    responses={404: {"description": "No such Upload, or its file never arrived"}},
)
async def get_file_url(
    upload_id: UUID,
    patient: ConsentedPatient,
    session: UserSession,
    token: AccessToken,
    storage: StorageClient,
    origin: Origin,
) -> FileUrlOut:
    """A signed URL for the Upload's original file, valid for 5 minutes. Logged as
    ``file.view``."""
    upload = await get_upload(session, upload_id)
    if upload is None or upload.status == "awaiting_file":
        raise _not_found()
    try:
        url = await storage.sign_download(UPLOADS_BUCKET, upload.storage_path, token)
    except StorageRefused as e:
        if e.status in (400, 404):
            raise _not_found() from e
        raise Problem(502, detail="Storage did not issue a file URL") from e
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient.user_id,
            actor_type="patient",
            actor_id=patient.user_id,
            action="file.view",
            target_type="upload",
            target_id=upload.id,
            origin=origin,
        ),
    )
    return FileUrlOut(url=url, mime_type=upload.mime_type, expires_in=DOWNLOAD_SECONDS)
