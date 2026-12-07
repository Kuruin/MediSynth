import type { TimelineReport, TimelineTest } from "@/lib/api/client";
import { abnormalLabel, shownValue } from "@/lib/findings";

/*
 * Trends (GLOSSARY: Catalogue test): a test's values over time, for each
 * Catalogue test a Patient has on 2 or more dated Reports. Only Findings
 * matched to a Catalogue test are grouped, so "HbA1c" and "Glycosylated
 * Haemoglobin" on different Reports are one trend. Values are what the record
 * views show: the Patient's latest Correction, else as printed.
 */

/** A printed reference range as numbers; an open end is null. */
export type Range = { low: number | null; high: number | null };

export type TrendPoint = {
  findingId: string;
  /** The Report date, "YYYY-MM-DD". */
  date: string;
  value: number;
  /** The value as the record views show it, e.g. "6.4". */
  valueText: string;
  /** Why the value is marked, in words; null when it isn't. */
  flag: string | null;
  /** Where a marked value sits against its own printed range, when that reads as numbers. */
  direction: "above" | "below" | null;
  corrected: boolean;
};

export type Trend = {
  /** The Catalogue test's name, e.g. "LDL cholesterol". */
  test: string;
  unit: string | null;
  /** Oldest first. */
  points: TrendPoint[];
  /** The range printed on the latest Report, if it reads as numbers. */
  range: Range | null;
  rangeText: string | null;
};

const NUMBER = String.raw`(\d+(?:\.\d+)?)`;

/**
 * A plain number as printed ("104", "7.8", Indian grouping "1,50,000"), else
 * null: values like "<0.5", "Positive" or "7.8 H" are not plotted.
 */
export function parseValue(printed: string): number | null {
  const plain = printed.trim().replace(/,/g, "");
  return new RegExp(`^${NUMBER}$`).test(plain) ? Number(plain) : null;
}

/**
 * The one range in a printed range ("(70 - 100)", "Optimal: < 100", ">40",
 * "Up to 40"), else null: two ranges ("Male: 13-17 Female: 12-15") or none
 * ("Negative") shade nothing rather than guess.
 */
export function parseRange(printed: string | null): Range | null {
  if (!printed) return null;
  const text = printed
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/≤/g, "<")
    .replace(/≥/g, ">");
  const between = [...text.matchAll(new RegExp(`${NUMBER}\\s*-\\s*${NUMBER}`, "g"))];
  const below = [...text.matchAll(new RegExp(`(?:<=?|up\\s*to)\\s*${NUMBER}`, "g"))];
  const above = [...text.matchAll(new RegExp(`>=?\\s*${NUMBER}`, "g"))];
  if (between.length + below.length + above.length !== 1) return null;
  if (between[0]) {
    const low = Number(between[0][1]);
    const high = Number(between[0][2]);
    return low <= high ? { low, high } : null;
  }
  if (below[0]) return { low: null, high: Number(below[0][1]) };
  return { low: Number(above[0]![1]), high: null };
}

type Reading = {
  test: string;
  reportId: string;
  unit: string | null;
  rangeText: string | null;
  point: TrendPoint;
};

function sideOf(value: number, range: Range | null): "above" | "below" | null {
  if (range?.high != null && value > range.high) return "above";
  if (range?.low != null && value < range.low) return "below";
  return null;
}

function readingOf(f: TimelineTest, r: TimelineReport): Reading | null {
  if (!f.catalogue_test || !r.report_date) return null;
  const valueText = shownValue(f, "value_as_printed") ?? "";
  const value = parseValue(valueText);
  if (value === null) return null;
  const rangeText = shownValue(f, "range_as_printed");
  const range = parseRange(rangeText);
  const side = sideOf(value, range);
  const corrected = f.corrections.some((c) => c.field === "value_as_printed");
  // The Report's flag is about the printed value: a corrected one is judged
  // against its printed range instead, when the range reads as numbers.
  const flag =
    corrected && range ? (side ? "Outside the printed range" : null) : abnormalLabel(f);
  return {
    test: f.catalogue_test,
    reportId: r.id,
    unit: shownValue(f, "unit"),
    rangeText,
    point: {
      findingId: f.id,
      date: r.report_date,
      value,
      valueText: valueText.trim(),
      flag,
      direction: flag ? side : null,
      corrected,
    },
  };
}

/**
 * The trends in a Timeline: one per Catalogue test with values on 2 or more
 * Reports, in the order the tests first appear in `reports` (the API gives
 * them newest first, so the latest Report's order). A trend keeps only values
 * in its latest value's unit, so units are never mixed on one chart.
 */
export function trendsOf(reports: readonly TimelineReport[]): Trend[] {
  const byTest = new Map<string, Reading[]>();
  for (const r of reports) {
    for (const f of r.findings) {
      if (f.kind !== "test") continue;
      const reading = readingOf(f, r);
      if (!reading) continue;
      byTest.set(reading.test, [...(byTest.get(reading.test) ?? []), reading]);
    }
  }

  const trends: Trend[] = [];
  for (const [test, readings] of byTest) {
    // Newest first, whatever order the Reports came in.
    const newestFirst = [...readings].sort((a, b) =>
      b.point.date.localeCompare(a.point.date),
    );
    const latest = newestFirst[0]!;
    const sameUnit = newestFirst.filter((x) => x.unit === latest.unit);
    if (new Set(sameUnit.map((x) => x.reportId)).size < 2) continue;
    trends.push({
      test,
      unit: latest.unit,
      points: sameUnit.map((x) => x.point).reverse(),
      range: parseRange(latest.rangeText),
      rangeText: latest.rangeText,
    });
  }
  return trends;
}

/** The smallest of 1, 2, 2.5 and 5 times a power of ten that is at least `raw`. */
function roundStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
}

/**
 * A chart's y-axis: round-number ticks spanning every value and every end of
 * the printed range, so the shaded range is always in view.
 */
export function yAxis(
  values: number[],
  range: Range | null,
): { domain: [number, number]; ticks: number[] } {
  const all = [...values, range?.low, range?.high].filter(
    (v): v is number => v !== null && v !== undefined,
  );
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.2 || 1;
    lo -= pad;
    hi += pad;
  }
  const step = roundStep((hi - lo) / 3);
  let min = Math.floor(lo / step) * step;
  let max = Math.ceil(hi / step) * step;
  // A one-ended range ("< 100") on the axis's edge would shade nothing: show a step past it.
  if (range && range.low === null && range.high !== null && min >= range.high) {
    min = lo >= 0 ? Math.max(0, min - step) : min - step;
  }
  if (range && range.high === null && range.low !== null && max <= range.low) {
    max += step;
  }
  const ticks: number[] = [];
  for (let i = 0; min + i * step <= max + step / 1e6; i++) {
    ticks.push(Number((min + i * step).toFixed(10)));
  }
  return { domain: [ticks[0]!, ticks.at(-1)!], ticks };
}
