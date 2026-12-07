"""Scoring an extractor against the synthetic corpus's answer keys."""

from datetime import date
from pathlib import Path

from medisynth.domain.extraction import (
    ExtractedReport,
    ExtractionResult,
    MedicationFinding,
    PatientSummary,
    TestFinding,
)
from medisynth.extraction import FixtureExtractor
from medisynth.extraction.scoring import Score, score, score_corpus

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "synthetic-reports"

HB = TestFinding(
    test_as_printed="Hb",
    value_as_printed="11.2",
    unit="g/dL",
    range_as_printed="12.0 - 15.5",
    flagged_on_report=True,
    catalogue_test="Haemoglobin",
    abnormal_vs_range=True,
)
TSH = TestFinding(
    test_as_printed="TSH",
    value_as_printed="2.1",
    unit="µIU/mL",
    range_as_printed="0.27 - 4.2",
    flagged_on_report=False,
    catalogue_test="TSH",
    abnormal_vs_range=False,
)
METFORMIN = MedicationFinding(
    name_as_printed="Tab. Metformin", dose="500 mg", frequency="1-0-1", duration="30 days"
)
SUMMARY = PatientSummary(en="e", hi="h", mr="m")

EXPECTED = ExtractionResult(
    reports=(
        ExtractedReport(
            report_type="lab_report",
            report_date=date(2026, 2, 10),
            pages=(1,),
            findings=(HB, TSH),
        ),
        ExtractedReport(report_type="prescription", pages=(2,), findings=(METFORMIN,)),
    )
)


def test_a_perfect_extraction_matches_everything() -> None:
    perfect = ExtractionResult(
        reports=tuple(
            ExtractedReport(
                report_type=r.report_type,
                report_date=r.report_date,
                pages=r.pages,
                findings=r.findings,
                patient_summary=SUMMARY,
            )
            for r in EXPECTED.reports
        )
    )

    assert score(EXPECTED, perfect) == Score(
        reports_expected=2,
        reports_extracted=2,
        reports_matched=2,
        summaries=2,
        tests_expected=2,
        tests_extracted=2,
        tests_matched=2,
        values_correct=2,
        units_correct=2,
        ranges_correct=2,
        flags_correct=2,
        abnormal_correct=2,
        catalogue_correct=2,
        medications_expected=1,
        medications_extracted=1,
        medications_matched=1,
        medication_fields_correct=1,
    )


def test_misses_extras_and_wrong_fields_are_counted() -> None:
    sloppy = ExtractionResult(
        reports=(
            ExtractedReport(
                report_type="lab_report",
                report_date=date(2026, 2, 11),  # wrong date: the Report doesn't match
                findings=(
                    # Same test, spacing and case differ; wrong value; unit µ vs μ is fine.
                    TestFinding(
                        test_as_printed=" tsh ",
                        value_as_printed="2.7",
                        unit="μIU/mL",
                        range_as_printed="0.27 - 4.2",
                        flagged_on_report=None,
                        catalogue_test="TSH",
                        abnormal_vs_range=False,
                    ),
                    TestFinding(test_as_printed="Glucose", value_as_printed="90"),  # invented
                ),
            ),
            ExtractedReport(
                report_type="prescription",
                findings=(MedicationFinding(name_as_printed="TAB. METFORMIN", dose="500mg"),),
            ),
        )
    )

    assert score(EXPECTED, sloppy) == Score(
        reports_expected=2,
        reports_extracted=2,
        reports_matched=1,
        summaries=0,
        tests_expected=2,
        tests_extracted=2,
        tests_matched=1,
        values_correct=0,
        units_correct=1,
        ranges_correct=1,
        flags_correct=0,
        abnormal_correct=1,
        catalogue_correct=1,
        medications_expected=1,
        medications_extracted=1,
        medications_matched=1,
        medication_fields_correct=0,
    )


def test_scores_add_up_and_report_rates() -> None:
    total = Score(tests_expected=4, tests_extracted=5, tests_matched=4, values_correct=3)

    assert total + Score(tests_expected=1) == Score(
        tests_expected=5, tests_extracted=5, tests_matched=4, values_correct=3
    )
    assert total.rates()["test_recall"] == 1.0
    assert total.rates()["test_precision"] == 0.8
    assert total.rates()["value_accuracy"] == 0.75


async def test_the_fixture_extractor_scores_perfectly_on_its_own_answer_keys() -> None:
    results = await score_corpus(FIXTURES, FixtureExtractor(FIXTURES), delay_seconds=0)

    assert [r.upload_id for r in results] == ["S001", "S009", "S015", "S018", "S023"]
    assert all(r.error is None for r in results)
    total = sum((r.score for r in results), Score())
    assert total.tests_expected > 0
    rates = total.rates()
    assert rates["test_recall"] == 1.0
    assert rates["test_precision"] == 1.0
    assert rates["value_accuracy"] == 1.0
    assert rates["report_recall"] == 1.0
