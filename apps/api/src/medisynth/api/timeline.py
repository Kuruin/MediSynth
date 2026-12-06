"""``GET /timeline``: the Patient's own Timeline (spec #23 story 10, §7 Record).

``TimelineOut`` and ``timeline_out`` are the response shape for every view of a record: the
Doctor's (``GET /doctor/patients/{id}/timeline``) and the Share link's reuse them.
"""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, Field

from medisynth.api.deps import PATIENTS_ONLY, ConsentedPatient, Origin, UserSession
from medisynth.db.access_log import write_access_log
from medisynth.db.timeline import read_timeline
from medisynth.domain.access_log import AccessLogEntry
from medisynth.domain.extraction import ReportType
from medisynth.domain.timeline import (
    Correction,
    FindingField,
    Timeline,
    TimelineFinding,
    TimelineTest,
)
from medisynth.domain.uploads import MimeType

router = APIRouter(tags=["record"], dependencies=PATIENTS_ONLY)


class CorrectionOut(BaseModel):
    """The latest Correction of one field, by the Patient: show the corrected value, a
    "corrected by patient" mark and the original value."""

    field: FindingField
    original_value: str | None
    """As printed on the Report (the Finding's own field keeps it too)."""
    corrected_value: str
    corrected_at: datetime


class TestFindingOut(BaseModel):
    __test__ = False  # not a pytest test class

    kind: Literal["test"]
    id: UUID
    test_as_printed: str
    value_as_printed: str
    unit: str | None
    range_as_printed: str | None
    flagged_on_report: bool | None
    """The Report itself marks the value."""
    abnormal_vs_range: bool | None
    """The value is outside its printed range."""
    abnormal: bool
    """Either of the two: show it as text or an icon, never by colour alone."""
    corrections: list[CorrectionOut]
    """The latest Correction per corrected field; empty if never corrected. The fields above
    stay as printed."""


class MedicationFindingOut(BaseModel):
    kind: Literal["medication"]
    id: UUID
    name_as_printed: str
    dose: str | None
    frequency: str | None
    duration: str | None
    instructions: str | None
    corrections: list[CorrectionOut]
    """The latest Correction per corrected field; empty if never corrected. The fields above
    stay as printed."""


FindingOut = Annotated[TestFindingOut | MedicationFindingOut, Field(discriminator="kind")]


class ReportOut(BaseModel):
    id: UUID
    upload_id: UUID
    """Open the original file with this Upload's file URL."""
    upload_mime_type: MimeType
    report_type: ReportType
    report_date: date | None
    """The date of the clinical event, not of the Upload."""
    pages: list[int]
    findings: list[FindingOut]


class TimelineOut(BaseModel):
    reports: list[ReportOut]
    """Newest Report date first; Reports without a date last."""


def _corrections_out(corrections: tuple[Correction, ...]) -> list[CorrectionOut]:
    return [
        CorrectionOut(
            field=c.field,
            original_value=c.original_value,
            corrected_value=c.corrected_value,
            corrected_at=c.corrected_at,
        )
        for c in corrections
    ]


def finding_out(f: TimelineFinding) -> TestFindingOut | MedicationFindingOut:
    if isinstance(f, TimelineTest):
        return TestFindingOut(
            kind="test",
            id=f.id,
            test_as_printed=f.test_as_printed,
            value_as_printed=f.value_as_printed,
            unit=f.unit,
            range_as_printed=f.range_as_printed,
            flagged_on_report=f.flagged_on_report,
            abnormal_vs_range=f.abnormal_vs_range,
            abnormal=f.abnormal,
            corrections=_corrections_out(f.corrections),
        )
    return MedicationFindingOut(
        kind="medication",
        id=f.id,
        name_as_printed=f.name_as_printed,
        dose=f.dose,
        frequency=f.frequency,
        duration=f.duration,
        instructions=f.instructions,
        corrections=_corrections_out(f.corrections),
    )


def timeline_out(timeline: Timeline) -> TimelineOut:
    return TimelineOut(
        reports=[
            ReportOut(
                id=r.id,
                upload_id=r.upload_id,
                upload_mime_type=r.upload_mime_type,
                report_type=r.report_type,
                report_date=r.report_date,
                pages=list(r.pages),
                findings=[finding_out(f) for f in r.findings],
            )
            for r in timeline.reports
        ]
    )


@router.get("/timeline")
async def get_timeline(
    patient: ConsentedPatient, session: UserSession, origin: Origin
) -> TimelineOut:
    """The Patient's Reports, newest Report date first, each with its Findings as printed.

    Logged as ``record.view`` (target: the Patient's record)."""
    timeline = await read_timeline(session, patient.user_id)
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient.user_id,
            actor_type="patient",
            actor_id=patient.user_id,
            action="record.view",
            target_type="record",
            target_id=patient.user_id,
            origin=origin,
        ),
    )
    return timeline_out(timeline)
