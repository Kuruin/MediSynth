"""Reading a Patient's Timeline from ``reports`` and ``findings`` (with each Report's Upload and
each Finding's latest Corrections).

Runs in the caller's session, as the user, so RLS decides whether the rows are visible: the
Patient's own record, or (once their read policies exist) a Doctor's granted Patient.
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from typing import Any, cast
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.domain.extraction import PatientSummary
from medisynth.domain.timeline import (
    MEDICATION_FIELDS,
    TEST_FIELDS,
    Correction,
    FindingField,
    Timeline,
    TimelineFinding,
    TimelineMedication,
    TimelineReport,
    TimelineTest,
)

_FIELD_ORDER = {f: i for i, f in enumerate((*TEST_FIELDS, *MEDICATION_FIELDS))}

_FINDING_COLUMNS = (
    "f.id, f.report_id, f.kind, f.test_as_printed, f.value_as_printed, f.unit,"
    " f.range_as_printed, f.flagged_on_report, f.abnormal_vs_range, f.catalogue_test,"
    " f.name_as_printed, f.dose,"
    " f.frequency, f.duration, f.instructions"
)


def in_field_order(corrections: Iterable[Correction]) -> tuple[Correction, ...]:
    """Corrections in the order the fields appear on a Finding."""
    return tuple(sorted(corrections, key=lambda c: _FIELD_ORDER[c.field]))


def _finding(row: Row[Any], corrections: Sequence[Correction]) -> TimelineFinding:
    latest = in_field_order(corrections)
    if row.kind == "test":
        return TimelineTest(
            id=row.id,
            test_as_printed=row.test_as_printed,
            value_as_printed=row.value_as_printed,
            unit=row.unit,
            range_as_printed=row.range_as_printed,
            flagged_on_report=row.flagged_on_report,
            abnormal_vs_range=row.abnormal_vs_range,
            catalogue_test=row.catalogue_test,
            corrections=latest,
        )
    return TimelineMedication(
        id=row.id,
        name_as_printed=row.name_as_printed,
        dose=row.dose,
        frequency=row.frequency,
        duration=row.duration,
        instructions=row.instructions,
        corrections=latest,
    )


async def read_findings(
    session: AsyncSession, where: str, params: Mapping[str, Any]
) -> list[tuple[UUID, TimelineFinding]]:
    """Live Findings matching ``where`` (SQL over alias ``f``, never user text), as
    ``(report_id, finding)`` in printed order, each with its latest Correction per field.
    Findings of an Upload being deleted are left out.

    The one place a Finding is read, so every record view shows the same correction marks."""
    rows = (
        await session.execute(
            text(
                f"select {_FINDING_COLUMNS} from public.findings f"  # noqa: S608
                f" where ({where}) and f.deleted_at is null"
                " and f.report_id in (select r.id from public.reports r"
                " join public.uploads u on u.id = r.upload_id where u.status <> 'deleting')"
                " order by f.report_id, f.position"
            ),
            dict(params),
        )
    ).all()
    corrections: defaultdict[UUID, list[Correction]] = defaultdict(list)
    if rows:
        for c in await session.execute(
            text(
                "select finding_id, field, original_value, corrected_value, corrected_at"
                " from public.finding_latest_corrections where finding_id = any(:ids)"
            ),
            {"ids": [r.id for r in rows]},
        ):
            corrections[c.finding_id].append(
                Correction(
                    field=cast(FindingField, c.field),
                    original_value=c.original_value,
                    corrected_value=c.corrected_value,
                    corrected_at=c.corrected_at,
                )
            )
    return [(r.report_id, _finding(r, corrections[r.id])) for r in rows]


def _summary(row: Row[Any]) -> PatientSummary | None:
    """All three languages or none (``reports_patient_summary_complete``)."""
    if row.summary_en is None:
        return None
    return PatientSummary(en=row.summary_en, hi=row.summary_hi, mr=row.summary_mr)


async def read_timeline(session: AsyncSession, patient_id: UUID) -> Timeline:
    """The Patient's Timeline: every Report the session may see, with its live Findings."""
    reports = (
        await session.execute(
            text(
                "select r.id, r.upload_id, u.mime_type, r.report_type, r.report_date, r.pages,"
                " r.summary_en, r.summary_hi, r.summary_mr"
                " from public.reports r"
                " join public.uploads u on u.id = r.upload_id"
                " where r.patient_id = :patient and u.status <> 'deleting'"
                " order by r.report_date desc nulls last, u.created_at desc, u.id, r.position"
            ),
            {"patient": patient_id},
        )
    ).all()
    by_report: defaultdict[UUID, list[TimelineFinding]] = defaultdict(list)
    for report_id, finding in await read_findings(
        session, "f.patient_id = :patient", {"patient": patient_id}
    ):
        by_report[report_id].append(finding)
    return Timeline(
        reports=tuple(
            TimelineReport(
                id=r.id,
                upload_id=r.upload_id,
                upload_mime_type=r.mime_type,
                report_type=r.report_type,
                report_date=r.report_date,
                pages=tuple(r.pages),
                findings=tuple(by_report[r.id]),
                patient_summary=_summary(r),
            )
            for r in reports
        )
    )
