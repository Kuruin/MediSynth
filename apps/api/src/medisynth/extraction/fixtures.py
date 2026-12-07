"""``FixtureExtractor``: answers from committed answer keys instead of reading the file.

A fixtures folder holds sample files with their answer keys side by side (``S001.pdf`` and
``S001.json``), in the synthetic corpus format (``tools/synthetic-reports/``, corpus ticket #4).
A file whose SHA-256 matches a sample gets that sample's Reports and Findings; any other file
gets one ``other`` Report with no Findings.
"""

import hashlib
import json
from datetime import date
from pathlib import Path
from typing import Any

from medisynth.domain.extraction import (
    UNRECOGNISED,
    ExtractedReport,
    ExtractionResult,
    Finding,
    MedicationFinding,
    TestFinding,
)
from medisynth.extraction.base import ExtractionInput

_SAMPLE_SUFFIXES = (".pdf", ".jpg", ".jpeg", ".png")


class FixtureExtractor:
    def __init__(self, fixtures: Path) -> None:
        self._by_sha256: dict[str, ExtractionResult] = {}
        if not fixtures.is_dir():
            return
        for sample in sorted(fixtures.iterdir()):
            key = sample.with_suffix(".json")
            if sample.suffix.lower() in _SAMPLE_SUFFIXES and key.is_file():
                sha256 = hashlib.sha256(sample.read_bytes()).hexdigest()
                self._by_sha256[sha256] = parse_answer_key(
                    json.loads(key.read_text(encoding="utf-8"))
                )

    async def extract(self, file: ExtractionInput) -> ExtractionResult:
        return self.answer_key(file.sha256) or UNRECOGNISED

    def answer_key(self, sha256: str) -> ExtractionResult | None:
        """The sample's Reports and Findings, or None if the file is not a sample."""
        return self._by_sha256.get(sha256)


def _text(value: Any) -> str | None:
    """Answer keys write an absent field as ``""``."""
    return None if value in (None, "") else str(value)


def parse_answer_key(key: dict[str, Any]) -> ExtractionResult:
    """An answer key (corpus format) as the ``ExtractionResult`` a perfect extractor returns."""
    return ExtractionResult(reports=tuple(_report(r) for r in key["reports"]))


def _report(r: dict[str, Any]) -> ExtractedReport:
    tests: list[Finding] = [
        TestFinding(
            test_as_printed=f["test_as_printed"],
            value_as_printed=str(f["value"]),
            unit=_text(f.get("unit")),
            range_as_printed=_text(f.get("range_as_printed")),
            flagged_on_report=f.get("flagged_on_report"),
            catalogue_test=_text(f.get("catalogue_test")),
            abnormal_vs_range=f.get("abnormal_vs_range"),
        )
        for f in r.get("findings", [])
    ]
    medications: list[Finding] = [
        MedicationFinding(
            name_as_printed=m["name_as_printed"],
            dose=_text(m.get("dose")),
            frequency=_text(m.get("frequency")),
            duration=_text(m.get("duration")),
            instructions=_text(m.get("instructions")),
        )
        for m in r.get("medications", [])
    ]
    printed = r.get("patient_as_printed") or {}
    report_date = r.get("report_date")
    return ExtractedReport(
        report_type=r["report_type"],
        report_date=date.fromisoformat(report_date) if report_date else None,
        pages=tuple(r.get("pages", [])),
        patient_name_as_printed=_text(printed.get("name")),
        findings=(*tests, *medications),
    )
