"""Correcting and deleting a Patient's own Finding (spec #23 stories 12 and 13).

A Correction is a new ``finding_corrections`` row per field: the Finding keeps what was printed.
Deleting sets ``deleted_at``. Both run as the Patient (RLS: own Findings only) and write the
Access log in the same transaction.
"""

from collections.abc import Mapping
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.access_log import write_access_log
from medisynth.db.timeline import read_findings
from medisynth.domain.access_log import AccessLogEntry, Action, RequestOrigin
from medisynth.domain.timeline import (
    MEDICATION_FIELDS,
    TEST_FIELDS,
    FindingField,
    TimelineFinding,
    TimelineTest,
)


class FindingNotFound(Exception):
    """No live Finding with that id in the Patient's record."""


class FieldNotCorrectable(Exception):
    """A field of the other kind of Finding (e.g. a dose on a test result)."""

    def __init__(self, fields: list[str]) -> None:
        super().__init__(", ".join(fields))
        self.fields = fields


async def _own_finding(
    session: AsyncSession, patient_id: UUID, finding_id: UUID
) -> TimelineFinding:
    found = await read_findings(
        session, "f.id = :id and f.patient_id = :patient", {"id": finding_id, "patient": patient_id}
    )
    if not found:
        raise FindingNotFound
    return found[0][1]


async def _log(
    session: AsyncSession,
    patient_id: UUID,
    finding_id: UUID,
    action: Action,
    origin: RequestOrigin,
) -> None:
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action=action,
            target_type="finding",
            target_id=finding_id,
            origin=origin,
        ),
    )


async def correct_finding(
    session: AsyncSession,
    patient_id: UUID,
    finding_id: UUID,
    changes: Mapping[FindingField, str],
    origin: RequestOrigin,
) -> TimelineFinding:
    """Record one Correction per changed field, log ``finding.correct`` once, and return the
    Finding as the Timeline now shows it. Raises ``FindingNotFound``, ``FieldNotCorrectable``."""
    finding = await _own_finding(session, patient_id, finding_id)
    allowed = TEST_FIELDS if isinstance(finding, TimelineTest) else MEDICATION_FIELDS
    wrong = [f for f in changes if f not in allowed]
    if wrong:
        raise FieldNotCorrectable(wrong)
    for field, value in changes.items():
        await session.execute(
            text(
                "insert into public.finding_corrections"
                " (finding_id, patient_id, field, corrected_value)"
                " values (:finding, :patient, :field, :value)"
            ),
            {"finding": finding_id, "patient": patient_id, "field": field, "value": value},
        )
    await _log(session, patient_id, finding_id, "finding.correct", origin)
    return await _own_finding(session, patient_id, finding_id)


async def delete_finding(
    session: AsyncSession, patient_id: UUID, finding_id: UUID, origin: RequestOrigin
) -> None:
    """Hide a live Finding from every record view and log ``finding.delete``. The row (and its
    Corrections) stay. Raises ``FindingNotFound`` (also when already deleted)."""
    deleted = await session.scalar(
        text(
            "update public.findings set deleted_at = now()"
            " where id = :id and patient_id = :patient and deleted_at is null"
            " returning id"
        ),
        {"id": finding_id, "patient": patient_id},
    )
    if deleted is None:
        raise FindingNotFound
    await _log(session, patient_id, finding_id, "finding.delete", origin)
