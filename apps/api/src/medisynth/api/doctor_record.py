"""A Doctor views a granted record, read-only (spec #23 story 20, §7 Access (Doctor)).

``GET /doctor/patients/{patient_id}/timeline`` and ``.../uploads/{upload_id}/file-url`` answer
only while the Doctor holds an active Access grant from the Patient (403 ``no-active-grant``
otherwise) and write ``record.view`` / ``file.view`` with the Doctor as the actor. RLS decides
the rows (``has_active_grant`` policies on uploads, reports and findings), so the Timeline is the
Patient's own ``read_timeline``.

There is deliberately no write route and no bulk export here.

Files: the Doctor has no Storage policy, so the URL is signed with the secret key, only for the
path of an Upload the Doctor just read through RLS; the view is logged in the same request.
"""

from typing import Any
from uuid import UUID

from fastapi import APIRouter

from medisynth.api.access import GrantedPatientOut
from medisynth.api.deps import DOCTORS_ONLY, CurrentUser, Origin, StorageClient, UserSession
from medisynth.api.problems import Problem
from medisynth.api.timeline import TimelineOut, timeline_out
from medisynth.api.uploads import FileUrlOut
from medisynth.db.access import get_granted_patient
from medisynth.db.access_log import write_access_log
from medisynth.db.timeline import read_timeline
from medisynth.db.uploads import get_upload
from medisynth.domain.access import GrantedPatient
from medisynth.domain.access_log import AccessLogEntry
from medisynth.domain.uploads import UPLOADS_BUCKET
from medisynth.storage import DOWNLOAD_SECONDS, StorageRefused

router = APIRouter(tags=["record"], dependencies=DOCTORS_ONLY)

NO_ACTIVE_GRANT = "https://medisynth.app/problems/no-active-grant"
_NO_GRANT: dict[int | str, dict[str, Any]] = {
    403: {"description": "No active Access grant from this Patient"}
}


class DoctorTimelineOut(TimelineOut):
    patient: GrantedPatientOut
    """Whose record this is, and when the Doctor's access ends."""


async def _granted(session: UserSession, doctor_id: UUID, patient_id: UUID) -> GrantedPatient:
    patient = await get_granted_patient(session, doctor_id, patient_id)
    if patient is None:
        raise Problem(
            403,
            type=NO_ACTIVE_GRANT,
            detail="This Patient has not granted you access, or your access has ended",
        )
    return patient


@router.get("/doctor/patients/{patient_id}/timeline", responses=_NO_GRANT)
async def get_patient_timeline(
    patient_id: UUID, user: CurrentUser, session: UserSession, origin: Origin
) -> DoctorTimelineOut:
    """The granted Patient's Timeline, exactly as the Patient sees it. Logged as
    ``record.view``."""
    patient = await _granted(session, user.user_id, patient_id)
    timeline = await read_timeline(session, patient_id)
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="doctor",
            actor_id=user.user_id,
            action="record.view",
            target_type="record",
            target_id=patient_id,
            origin=origin,
        ),
    )
    return DoctorTimelineOut(
        **timeline_out(timeline).model_dump(),
        patient=GrantedPatientOut(
            patient_id=patient.patient_id,
            medical_id=patient.medical_id,
            full_name=patient.full_name,
            expires_at=patient.expires_at,
        ),
    )


@router.get(
    "/doctor/patients/{patient_id}/uploads/{upload_id}/file-url",
    responses={
        **_NO_GRANT,
        404: {"description": "No such Upload of this Patient, or its file never arrived"},
    },
)
async def get_patient_file_url(
    patient_id: UUID,
    upload_id: UUID,
    user: CurrentUser,
    session: UserSession,
    storage: StorageClient,
    origin: Origin,
) -> FileUrlOut:
    """A signed URL for one of the granted Patient's original files, valid for 5 minutes.
    Logged as ``file.view``."""
    await _granted(session, user.user_id, patient_id)
    upload = await get_upload(session, upload_id)
    if upload is None or upload.patient_id != patient_id or upload.status == "awaiting_file":
        raise Problem(404, detail="No such upload")
    try:
        url = await storage.sign_service_download(UPLOADS_BUCKET, upload.storage_path)
    except StorageRefused as e:
        if e.status in (400, 404):
            raise Problem(404, detail="No such upload") from e
        raise Problem(502, detail="Storage did not issue a file URL") from e
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="doctor",
            actor_id=user.user_id,
            action="file.view",
            target_type="upload",
            target_id=upload.id,
            origin=origin,
        ),
    )
    return FileUrlOut(url=url, mime_type=upload.mime_type, expires_in=DOWNLOAD_SECONDS)
