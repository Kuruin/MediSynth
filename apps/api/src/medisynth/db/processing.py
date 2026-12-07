"""The worker's side of ``uploads``, ``reports`` and ``findings`` (spec #23 §8).

Runs as the worker's own role (``medisynth_worker``), whose grants and policies allow exactly
this: read an Upload, set its status, and replace its Reports and Findings.
"""

from typing import Any, cast
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.domain.extraction import (
    ExtractionResult,
    MedicationFinding,
    PatientSummary,
    TestFinding,
)
from medisynth.domain.uploads import Upload

_COLUMNS = (
    "id, patient_id, storage_path, sha256, mime_type, size_bytes, source, status, error,"
    " created_at, processed_at"
)


def _upload(row: Row[Any]) -> Upload:
    return Upload(
        id=row.id,
        patient_id=row.patient_id,
        storage_path=row.storage_path,
        sha256=row.sha256,
        mime_type=row.mime_type,
        size_bytes=row.size_bytes,
        source=row.source,
        status=row.status,
        error=row.error,
        created_at=row.created_at,
        processed_at=row.processed_at,
    )


async def start_processing(session: AsyncSession, upload_id: UUID) -> Upload | None:
    """Mark the Upload ``processing`` and return it, or None if there is nothing to process
    (it was deleted, or its file never arrived)."""
    row = (
        await session.execute(
            text(
                "update public.uploads set status = 'processing'"  # noqa: S608
                " where id = :id and status <> 'awaiting_file'"
                f" returning {_COLUMNS}"
            ),
            {"id": upload_id},
        )
    ).one_or_none()
    return None if row is None else _upload(row)


async def save_extraction(session: AsyncSession, upload: Upload, result: ExtractionResult) -> None:
    """Replace the Upload's Reports and Findings with ``result`` and mark it ``processed``.

    Run it in one transaction: a rerun then swaps the old Reports for the new ones atomically.
    """
    await session.execute(
        text("delete from public.reports where upload_id = :id"), {"id": upload.id}
    )
    for position, report in enumerate(result.reports):
        report_id = cast(
            UUID,
            (
                await session.execute(
                    text(
                        "insert into public.reports (upload_id, patient_id, position, report_type,"
                        " report_date, pages, patient_name_as_printed, summary_en, summary_hi,"
                        " summary_mr) values (:upload_id, :patient_id, :position, :report_type,"
                        " :report_date, :pages, :name, :summary_en, :summary_hi, :summary_mr)"
                        " returning id"
                    ),
                    {
                        "upload_id": upload.id,
                        "patient_id": upload.patient_id,
                        "position": position,
                        "report_type": report.report_type,
                        "report_date": report.report_date,
                        "pages": list(report.pages),
                        "name": report.patient_name_as_printed,
                        **_summary_columns(report.patient_summary),
                    },
                )
            ).scalar_one(),
        )
        for finding_position, finding in enumerate(report.findings):
            await session.execute(
                text(
                    "insert into public.findings (report_id, patient_id, position, kind,"
                    " test_as_printed, value_as_printed, unit, range_as_printed,"
                    " flagged_on_report, catalogue_test, abnormal_vs_range,"
                    " name_as_printed, dose, frequency, duration, instructions)"
                    " values (:report_id, :patient_id, :position, :kind,"
                    " :test_as_printed, :value_as_printed, :unit, :range_as_printed,"
                    " :flagged_on_report, :catalogue_test, :abnormal_vs_range,"
                    " :name_as_printed, :dose, :frequency, :duration, :instructions)"
                ),
                {
                    "report_id": report_id,
                    "patient_id": upload.patient_id,
                    "position": finding_position,
                    **_finding_columns(finding),
                },
            )
    await session.execute(
        text(
            "update public.uploads set status = 'processed', error = null, processed_at = now()"
            " where id = :id"
        ),
        {"id": upload.id},
    )


def _summary_columns(summary: PatientSummary | None) -> dict[str, str | None]:
    if summary is None:
        return {"summary_en": None, "summary_hi": None, "summary_mr": None}
    return {"summary_en": summary.en, "summary_hi": summary.hi, "summary_mr": summary.mr}


def _finding_columns(finding: TestFinding | MedicationFinding) -> dict[str, object]:
    columns = (
        "test_as_printed",
        "value_as_printed",
        "unit",
        "range_as_printed",
        "flagged_on_report",
        "catalogue_test",
        "abnormal_vs_range",
        "name_as_printed",
        "dose",
        "frequency",
        "duration",
        "instructions",
    )
    empty: dict[str, object] = {column: None for column in columns}
    if isinstance(finding, TestFinding):
        return {
            **empty,
            "kind": "test",
            "test_as_printed": finding.test_as_printed,
            "value_as_printed": finding.value_as_printed,
            "unit": finding.unit,
            "range_as_printed": finding.range_as_printed,
            "flagged_on_report": finding.flagged_on_report,
            "catalogue_test": finding.catalogue_test,
            "abnormal_vs_range": finding.abnormal_vs_range,
        }
    return {
        **empty,
        "kind": "medication",
        "name_as_printed": finding.name_as_printed,
        "dose": finding.dose,
        "frequency": finding.frequency,
        "duration": finding.duration,
        "instructions": finding.instructions,
    }


async def record_failure(
    session: AsyncSession, upload_id: UUID, error: str, *, will_retry: bool
) -> None:
    """Record a safe error code: back to ``queued`` if the job will retry, else ``failed``."""
    await session.execute(
        text(
            "update public.uploads set status = :status, error = :error"
            " where id = :id and status <> 'awaiting_file'"
        ),
        {"id": upload_id, "error": error, "status": "queued" if will_retry else "failed"},
    )
