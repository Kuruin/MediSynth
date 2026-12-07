"""The Timeline (GLOSSARY; spec #23 story 10): a Patient's Reports ordered by Report date, each
with its Findings exactly as printed. The same shape serves the Patient, a Doctor with an
Access grant and a Share link holder: only who may read it differs."""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from medisynth.domain.extraction import PatientSummary, ReportType
from medisynth.domain.uploads import MimeType

TestField = Literal["test_as_printed", "value_as_printed", "unit", "range_as_printed"]
MedicationField = Literal["name_as_printed", "dose", "frequency", "duration", "instructions"]
FindingField = TestField | MedicationField

TEST_FIELDS: tuple[TestField, ...] = (
    "test_as_printed",
    "value_as_printed",
    "unit",
    "range_as_printed",
)
MEDICATION_FIELDS: tuple[MedicationField, ...] = (
    "name_as_printed",
    "dose",
    "frequency",
    "duration",
    "instructions",
)


@dataclass(frozen=True)
class Correction:
    """The latest Correction (GLOSSARY) of one field of a Finding, by the Patient. The Finding
    itself keeps the value as printed; ``original_value`` repeats it."""

    field: FindingField
    original_value: str | None
    corrected_value: str
    corrected_at: datetime


@dataclass(frozen=True)
class TimelineTest:
    """A test Finding, as printed on the Report."""

    __test__ = False  # not a pytest test class

    id: UUID
    test_as_printed: str
    value_as_printed: str
    unit: str | None
    range_as_printed: str | None
    flagged_on_report: bool | None
    """The Report itself marks the value (H/L, a flag column, ``*``)."""
    abnormal_vs_range: bool | None
    """The value is outside its printed range, even if the Report doesn't flag it."""
    catalogue_test: str | None = None
    """The Catalogue test it was matched to (GLOSSARY), so it can be trended; None if unmatched."""
    corrections: tuple[Correction, ...] = ()
    """The latest Correction per corrected field, in field order. Empty if never corrected."""
    kind: Literal["test"] = "test"

    @property
    def abnormal(self) -> bool:
        return bool(self.flagged_on_report) or bool(self.abnormal_vs_range)


@dataclass(frozen=True)
class TimelineMedication:
    """A medication Finding, as printed on the Report."""

    id: UUID
    name_as_printed: str
    dose: str | None
    frequency: str | None
    duration: str | None
    instructions: str | None
    corrections: tuple[Correction, ...] = ()
    """The latest Correction per corrected field, in field order. Empty if never corrected."""
    kind: Literal["medication"] = "medication"


TimelineFinding = TimelineTest | TimelineMedication


@dataclass(frozen=True)
class TimelineReport:
    id: UUID
    upload_id: UUID
    """The Upload holding the original file (several Reports may share one)."""
    upload_mime_type: MimeType
    report_type: ReportType
    report_date: date | None
    """The date of the clinical event, not of the Upload. None if the Report shows none."""
    pages: tuple[int, ...]
    findings: tuple[TimelineFinding, ...]
    """In printed order. Deleted Findings are left out."""
    patient_summary: PatientSummary | None = None
    """In English, Hindi and Marathi; None if the extractor wrote none."""


@dataclass(frozen=True)
class Timeline:
    reports: tuple[TimelineReport, ...]
    """Newest Report date first; undated Reports last; same date: newest Upload first, then
    the order in the Upload."""
