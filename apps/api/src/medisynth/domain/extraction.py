"""What extraction finds in an Upload (GLOSSARY: Report, Finding; spec #23 §6.2, §8).

Every text field is kept exactly as printed: normalising is the pipeline's job, later.
"""

from dataclasses import dataclass, field
from datetime import date
from typing import Literal

ReportType = Literal["lab_report", "prescription", "discharge_summary", "imaging_report", "other"]


@dataclass(frozen=True)
class TestFinding:
    """One lab test on a Report."""

    __test__ = False  # not a pytest test class

    test_as_printed: str
    value_as_printed: str
    unit: str | None = None
    range_as_printed: str | None = None
    flagged_on_report: bool | None = None
    """Whether the Report itself marks the value (H/L, a flag column, ``*``)."""
    catalogue_test: str | None = None
    """The Catalogue test it matches, if known."""
    abnormal_vs_range: bool | None = None
    """Whether the value is outside its range, even when the Report doesn't flag it."""


@dataclass(frozen=True)
class MedicationFinding:
    """One medication on a prescription (or discharge) Report."""

    name_as_printed: str
    dose: str | None = None
    frequency: str | None = None
    duration: str | None = None
    instructions: str | None = None


Finding = TestFinding | MedicationFinding


@dataclass(frozen=True)
class PatientSummary:
    """A plain-language explanation of one Report (GLOSSARY: Patient summary), in each of the
    app's languages. Never a diagnosis: it says what the Report shows, not what to do."""

    en: str
    hi: str
    mr: str


@dataclass(frozen=True)
class ExtractedReport:
    report_type: ReportType
    report_date: date | None = None
    """The date of the clinical event, not of the Upload."""
    pages: tuple[int, ...] = ()
    """1-based pages of the Upload this Report spans."""
    patient_name_as_printed: str | None = None
    findings: tuple[Finding, ...] = field(default_factory=tuple[Finding, ...])
    """In the order printed."""
    patient_summary: PatientSummary | None = None
    """None when the extractor writes no summaries (``FixtureExtractor``)."""


@dataclass(frozen=True)
class ExtractionResult:
    reports: tuple[ExtractedReport, ...]
    """In the order they appear in the Upload."""


UNRECOGNISED = ExtractionResult(reports=(ExtractedReport(report_type="other"),))
"""One ``other`` Report with no Findings: what an extractor returns for a file it can't read."""
