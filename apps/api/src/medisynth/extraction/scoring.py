"""Scoring an extractor against the synthetic corpus's answer keys.

Run it from ``apps/api`` (the Gemini key comes from ``apps/api/.env``)::

    uv run python -m medisynth.extraction.scoring D:/MediSynth-corpus/synthetic --extractor gemini

Only answer keys marked ``"synthetic": true`` are scored, so a real report can't be sent to the
free Gemini key by pointing this at the wrong folder. Each file goes through ``strip_metadata``
first, as in the worker.

Matching is deliberately simple. Reports match on (Report type, Report date). Tests match on
the printed test name, and medications on the printed name, each compared case-, space- and
Unicode-insensitively (NFKC, so "µ" and "μ" agree). A matched test is then checked field by
field; a matched medication is right only if its dose, frequency and duration all are.
"""

import argparse
import asyncio
import hashlib
import json
import sys
import unicodedata
from collections import Counter
from collections.abc import Hashable, Iterable, Sequence
from dataclasses import asdict, dataclass, fields
from pathlib import Path
from typing import Any

from medisynth.domain.extraction import ExtractionResult, MedicationFinding, TestFinding
from medisynth.domain.uploads import MimeType
from medisynth.extraction.base import ExtractionInput, Extractor
from medisynth.extraction.fixtures import FixtureExtractor, parse_answer_key
from medisynth.extraction.metadata import strip_metadata

_MIME_TYPES: dict[str, MimeType] = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}


@dataclass(frozen=True)
class Score:
    """Counts for one Upload, or summed over many with ``+``."""

    reports_expected: int = 0
    reports_extracted: int = 0
    reports_matched: int = 0
    summaries: int = 0
    """Extracted Reports with a Patient summary in all three languages."""
    tests_expected: int = 0
    tests_extracted: int = 0
    tests_matched: int = 0
    values_correct: int = 0
    units_correct: int = 0
    ranges_correct: int = 0
    flags_correct: int = 0
    abnormal_correct: int = 0
    catalogue_correct: int = 0
    medications_expected: int = 0
    medications_extracted: int = 0
    medications_matched: int = 0
    medication_fields_correct: int = 0

    def __add__(self, other: "Score") -> "Score":
        return Score(
            **{f.name: getattr(self, f.name) + getattr(other, f.name) for f in fields(self)}
        )

    def rates(self) -> dict[str, float | None]:
        """Each rate, or None where its denominator is 0."""

        def rate(part: int, whole: int) -> float | None:
            return None if whole == 0 else round(part / whole, 4)

        return {
            "report_recall": rate(self.reports_matched, self.reports_expected),
            "summary_coverage": rate(self.summaries, self.reports_extracted),
            "test_recall": rate(self.tests_matched, self.tests_expected),
            "test_precision": rate(self.tests_matched, self.tests_extracted),
            "value_accuracy": rate(self.values_correct, self.tests_matched),
            "unit_accuracy": rate(self.units_correct, self.tests_matched),
            "range_accuracy": rate(self.ranges_correct, self.tests_matched),
            "flag_accuracy": rate(self.flags_correct, self.tests_matched),
            "abnormal_accuracy": rate(self.abnormal_correct, self.tests_matched),
            "catalogue_accuracy": rate(self.catalogue_correct, self.tests_matched),
            "medication_recall": rate(self.medications_matched, self.medications_expected),
            "medication_precision": rate(self.medications_matched, self.medications_extracted),
            "medication_field_accuracy": rate(
                self.medication_fields_correct, self.medications_matched
            ),
        }


def _norm(value: object) -> str | None:
    if value is None:
        return None
    text = unicodedata.normalize("NFKC", str(value)).casefold()
    return " ".join(text.split()) or None


def _matched_count(expected: Iterable[Hashable], extracted: Iterable[Hashable]) -> int:
    return sum((Counter(expected) & Counter(extracted)).values())


def _pairs[T](expected: Sequence[T], extracted: Sequence[T], key: Any) -> list[tuple[T, T]]:
    """Each expected item with the first unused extracted item of the same key."""
    unused = list(extracted)
    pairs: list[tuple[T, T]] = []
    for e in expected:
        for i, x in enumerate(unused):
            if key(e) == key(x):
                pairs.append((e, unused.pop(i)))
                break
    return pairs


def score(expected: ExtractionResult, extracted: ExtractionResult) -> Score:
    """How well ``extracted`` matches the answer key ``expected`` for one Upload."""

    def tests(r: ExtractionResult) -> list[TestFinding]:
        return [f for rep in r.reports for f in rep.findings if isinstance(f, TestFinding)]

    def medications(r: ExtractionResult) -> list[MedicationFinding]:
        return [f for rep in r.reports for f in rep.findings if isinstance(f, MedicationFinding)]

    test_pairs = _pairs(tests(expected), tests(extracted), lambda t: _norm(t.test_as_printed))
    medication_pairs = _pairs(
        medications(expected), medications(extracted), lambda m: _norm(m.name_as_printed)
    )

    def same(e: object, x: object) -> bool:
        return _norm(e) == _norm(x)

    return Score(
        reports_expected=len(expected.reports),
        reports_extracted=len(extracted.reports),
        reports_matched=_matched_count(
            ((r.report_type, r.report_date) for r in expected.reports),
            ((r.report_type, r.report_date) for r in extracted.reports),
        ),
        summaries=sum(r.patient_summary is not None for r in extracted.reports),
        tests_expected=len(tests(expected)),
        tests_extracted=len(tests(extracted)),
        tests_matched=len(test_pairs),
        values_correct=sum(same(e.value_as_printed, x.value_as_printed) for e, x in test_pairs),
        units_correct=sum(same(e.unit, x.unit) for e, x in test_pairs),
        ranges_correct=sum(same(e.range_as_printed, x.range_as_printed) for e, x in test_pairs),
        flags_correct=sum(e.flagged_on_report == x.flagged_on_report for e, x in test_pairs),
        abnormal_correct=sum(e.abnormal_vs_range == x.abnormal_vs_range for e, x in test_pairs),
        catalogue_correct=sum(e.catalogue_test == x.catalogue_test for e, x in test_pairs),
        medications_expected=len(medications(expected)),
        medications_extracted=len(medications(extracted)),
        medications_matched=len(medication_pairs),
        medication_fields_correct=sum(
            same(e.dose, x.dose) and same(e.frequency, x.frequency) and same(e.duration, x.duration)
            for e, x in medication_pairs
        ),
    )


@dataclass(frozen=True)
class UploadResult:
    upload_id: str
    kind: str
    score: Score
    error: str | None = None
    """Why the extractor failed on this file (a safe code), or None."""


def _samples(corpus: Path) -> list[tuple[Path, dict[str, Any]]]:
    samples: list[tuple[Path, dict[str, Any]]] = []
    for key_path in sorted(corpus.glob("*.json")):
        key: dict[str, Any] = json.loads(key_path.read_text(encoding="utf-8"))
        if key.get("synthetic") is not True:
            continue  # never send a file that isn't marked synthetic
        for suffix in _MIME_TYPES:
            sample = key_path.with_suffix(suffix)
            if sample.is_file():
                samples.append((sample, key))
                break
    return samples


async def score_corpus(
    corpus: Path,
    extractor: Extractor,
    *,
    only: Iterable[str] = (),
    delay_seconds: float = 0,
) -> list[UploadResult]:
    """Score every synthetic sample in ``corpus`` (or just ``only``), one file at a time."""
    wanted = set(only)
    results: list[UploadResult] = []
    for sample, key in _samples(corpus):
        if wanted and sample.stem not in wanted:
            continue
        if results and delay_seconds:
            await asyncio.sleep(delay_seconds)  # stay under free-tier rate limits
        expected = parse_answer_key(key)
        content = sample.read_bytes()
        mime_type = _MIME_TYPES[sample.suffix.lower()]
        upload = ExtractionInput(
            content=strip_metadata(content, mime_type),
            mime_type=mime_type,
            sha256=hashlib.sha256(content).hexdigest(),
        )
        kind = str(key.get("kind", ""))
        try:
            extracted = await extractor.extract(upload)
        except Exception as e:
            results.append(
                UploadResult(
                    sample.stem, kind, score(expected, ExtractionResult(reports=())), str(e)
                )
            )
            continue
        results.append(UploadResult(sample.stem, kind, score(expected, extracted)))
    return results


def _report(results: list[UploadResult]) -> str:
    lines = [f"{'upload':<7}{'kind':<25}{'tests':>12}{'values':>9}{'meds':>8}  error"]
    for r in results:
        s = r.score
        lines.append(
            f"{r.upload_id:<7}{r.kind:<25}"
            f"{f'{s.tests_matched}/{s.tests_expected}':>12}"
            f"{f'{s.values_correct}/{s.tests_matched}':>9}"
            f"{f'{s.medications_matched}/{s.medications_expected}':>8}"
            f"  {r.error or ''}"
        )
    total = sum((r.score for r in results), Score())
    lines.append("")
    for name, value in total.rates().items():
        lines.append(f"{name:<27}{'-' if value is None else f'{value:.1%}':>8}")
    failed = sum(r.error is not None for r in results)
    lines.append(f"{'files failed':<27}{failed:>8}")
    return "\n".join(lines)


async def _main(args: argparse.Namespace) -> list[UploadResult]:
    if args.extractor == "fixture":
        return await score_corpus(args.corpus, FixtureExtractor(args.corpus), only=args.only)
    from medisynth.extraction.gemini import GeminiExtractor
    from medisynth.settings import ExtractorSettings

    settings = ExtractorSettings()
    if settings.gemini_api_key is None:
        raise SystemExit("Set MEDISYNTH_GEMINI_API_KEY in apps/api/.env (a free AI Studio key).")
    # GeminiExtractor directly, without the offline fallback: a fallback answer would score 100%.
    gemini = GeminiExtractor(
        api_key=settings.gemini_api_key.get_secret_value(),
        model=args.model or settings.gemini_model,
    )
    try:
        return await score_corpus(args.corpus, gemini, only=args.only, delay_seconds=args.delay)
    finally:
        await gemini.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m medisynth.extraction.scoring",
        description="Score an extractor against the synthetic corpus's answer keys.",
    )
    parser.add_argument("corpus", type=Path, help="folder of S001.pdf + S001.json pairs")
    parser.add_argument("--extractor", choices=["gemini", "fixture"], default="gemini")
    parser.add_argument("--model", help="Gemini model (default: MEDISYNTH_GEMINI_MODEL)")
    parser.add_argument("--only", nargs="*", default=[], help="upload ids, e.g. S001 S018")
    parser.add_argument("--delay", type=float, default=6.0, help="seconds between files")
    parser.add_argument("--out", type=Path, help="also write the results as JSON here")
    args = parser.parse_args(argv)
    results = asyncio.run(_main(args))
    print(_report(results))
    if args.out:
        total = sum((r.score for r in results), Score())
        args.out.write_text(
            json.dumps(
                {
                    "uploads": [asdict(r) for r in results],
                    "total": asdict(total),
                    "rates": total.rates(),
                },
                indent=2,
            ),
            encoding="utf-8",
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
