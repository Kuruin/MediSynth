"""Reading a Patient's Timeline from ``reports`` and ``findings`` (with each Report's Upload).

Runs in the caller's session, as the user, so RLS decides whether the rows are visible: the
Patient's own record, or (once their read policies exist) a Doctor's granted Patient.
"""

from collections import defaultdict
from typing import Any
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.domain.timeline import (
    Timeline,
    TimelineFinding,
    TimelineMedication,
    TimelineReport,
    TimelineTest,
)


def _finding(row: Row[Any]) -> TimelineFinding:
    if row.kind == "test":
        return TimelineTest(
            id=row.id,
            test_as_printed=row.test_as_printed,
            value_as_printed=row.value_as_printed,
            unit=row.unit,
            range_as_printed=row.range_as_printed,
            flagged_on_report=row.flagged_on_report,
            abnormal_vs_range=row.abnormal_vs_range,
        )
    return TimelineMedication(
        id=row.id,
        name_as_printed=row.name_as_printed,
        dose=row.dose,
        frequency=row.frequency,
        duration=row.duration,
        instructions=row.instructions,
    )


async def read_timeline(session: AsyncSession, patient_id: UUID) -> Timeline:
    """The Patient's Timeline: every Report the session may see, with its live Findings."""
    reports = (
        await session.execute(
            text(
                "select r.id, r.upload_id, u.mime_type, r.report_type, r.report_date, r.pages"
                " from public.reports r"
                " join public.uploads u on u.id = r.upload_id"
                " where r.patient_id = :patient and u.status <> 'deleting'"
                " order by r.report_date desc nulls last, u.created_at desc, u.id, r.position"
            ),
            {"patient": patient_id},
        )
    ).all()
    findings = await session.execute(
        text(
            "select id, report_id, kind, test_as_printed, value_as_printed, unit,"
            " range_as_printed, flagged_on_report, abnormal_vs_range, name_as_printed, dose,"
            " frequency, duration, instructions"
            " from public.findings"
            " where patient_id = :patient and deleted_at is null"
            " order by report_id, position"
        ),
        {"patient": patient_id},
    )
    by_report: defaultdict[UUID, list[TimelineFinding]] = defaultdict(list)
    for row in findings:
        by_report[row.report_id].append(_finding(row))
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
            )
            for r in reports
        )
    )
