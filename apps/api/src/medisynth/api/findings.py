"""``/findings/{id}``: a Patient corrects or deletes a Finding on their Timeline (spec #23
stories 12 and 13, §7 Record).

``PATCH`` records one Correction per field given (the printed value is kept) and logs
``finding.correct``; ``DELETE`` hides the Finding from every record view and logs
``finding.delete``.
"""

from typing import Annotated, Self, cast
from uuid import UUID

from fastapi import APIRouter, Response, status
from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator

from medisynth.api.deps import PATIENTS_ONLY, ConsentedPatient, CurrentUser, Origin, UserSession
from medisynth.api.problems import Problem
from medisynth.api.timeline import FindingOut, finding_out
from medisynth.db.findings import (
    FieldNotCorrectable,
    FindingNotFound,
    correct_finding,
    delete_finding,
)
from medisynth.domain.timeline import FindingField

router = APIRouter(tags=["record"], dependencies=PATIENTS_ONLY)

_PROBLEMS = "https://medisynth.app/problems"

CorrectedValue = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
]


class FindingCorrection(BaseModel):
    """The fields to correct and their right values. Give only the fields that are wrong; a
    test result takes the test fields, a medication the medication fields."""

    model_config = ConfigDict(extra="forbid")

    test_as_printed: CorrectedValue | None = None
    value_as_printed: CorrectedValue | None = None
    unit: CorrectedValue | None = None
    range_as_printed: CorrectedValue | None = None
    name_as_printed: CorrectedValue | None = None
    dose: CorrectedValue | None = None
    frequency: CorrectedValue | None = None
    duration: CorrectedValue | None = None
    instructions: CorrectedValue | None = None

    @model_validator(mode="after")
    def _some_field(self) -> Self:
        given = self.model_dump(exclude_unset=True)
        if not given:
            raise ValueError("give at least one field to correct")
        if any(v is None for v in given.values()):
            raise ValueError("a correction needs a value")
        return self

    def changes(self) -> dict[FindingField, str]:
        return cast(dict[FindingField, str], self.model_dump(exclude_unset=True))


def _not_found() -> Problem:
    return Problem(
        404, type=f"{_PROBLEMS}/finding-not-found", detail="No such Finding on your Timeline"
    )


@router.patch("/findings/{finding_id}")
async def patch_finding(
    finding_id: UUID,
    body: FindingCorrection,
    patient: ConsentedPatient,
    session: UserSession,
    origin: Origin,
) -> FindingOut:
    """Correct a Finding: one Correction per field given. Returns the Finding as the Timeline
    now shows it. 404 ``finding-not-found`` if it isn't the Patient's or was deleted; 422
    ``field-not-correctable`` (with ``fields``) for fields of the other kind of Finding."""
    try:
        finding = await correct_finding(
            session, patient.user_id, finding_id, body.changes(), origin
        )
    except FindingNotFound:
        raise _not_found() from None
    except FieldNotCorrectable as e:
        raise Problem(
            422,
            type=f"{_PROBLEMS}/field-not-correctable",
            detail="Those fields don't belong to this kind of Finding",
            fields=e.fields,
        ) from None
    return finding_out(finding)


@router.delete("/findings/{finding_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_finding(
    finding_id: UUID, patient: CurrentUser, session: UserSession, origin: Origin
) -> Response:
    """Delete a Finding: it disappears from the Timeline (and every view of the record). 404
    ``finding-not-found`` if it isn't the Patient's or is already deleted. Not consent-gated,
    like deleting an Upload: a Patient can always remove data."""
    try:
        await delete_finding(session, patient.user_id, finding_id, origin)
    except FindingNotFound:
        raise _not_found() from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)
