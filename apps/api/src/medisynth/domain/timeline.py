"""The Timeline (GLOSSARY; spec #23 story 10): a Patient's Reports ordered by Report date, each
with its Findings exactly as printed. The same shape serves the Patient, a Doctor with an
Access grant and a Share link holder: only who may read it differs."""

from dataclasses import dataclass
from datetime import date
from typing import Literal
from uuid import UUID

from medisynth.domain.extraction import ReportType
from medisynth.domain.uploads import MimeType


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


@dataclass(frozen=True)
class Timeline:
    reports: tuple[TimelineReport, ...]
    """Newest Report date first; undated Reports last; same date: newest Upload first, then
    the order in the Upload."""
