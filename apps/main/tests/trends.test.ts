import { describe, expect, it } from "vitest";
import type { TimelineReport } from "@/lib/api/client";
import { parseRange, parseValue, trendsOf, yAxis } from "@/lib/trends";
import { report, testFinding } from "./support";

/**
 * The fake 3-report series in the synthetic corpus (D:/MediSynth-corpus/
 * synthetic S020, S021, S022: one Patient, HbA1c and LDL improving), every
 * Finding as printed, as the API returns it: newest first.
 */
function lab(
  date: string,
  rows: [catalogue: string, printed: string, value: string, unit: string, range: string, flagged: boolean][],
): TimelineReport {
  return report({
    report_date: date,
    findings: rows.map(([catalogue, printed, value, unit, range, flagged]) =>
      testFinding({
        catalogue_test: catalogue,
        test_as_printed: printed,
        value_as_printed: value,
        unit,
        range_as_printed: range,
        flagged_on_report: flagged,
        abnormal_vs_range: flagged,
        abnormal: flagged,
      }),
    ),
  });
}

const S022 = lab("2025-10-03", [
  ["Fasting blood glucose", "Plasma Glucose (F)", "93", "mg/dL", "(70 - 100)", false],
  ["Post-prandial blood glucose", "PPBS", "55", "mg/dL", "(70 - 140)", true],
  ["HbA1c", "Glycosylated Haemoglobin", "6.4", "%", "Non-diabetic: < 5.7", true],
  ["Total cholesterol", "Total Cholesterol", "232", "mg/dL", "< 200", true],
  ["Triglycerides", "Triglycerides", "169", "mg/dL", "Normal: < 150", true],
  ["HDL cholesterol", "Cholesterol - HDL", "51", "mg/dL", ">40", false],
  ["LDL cholesterol", "LDL Cholesterol", "104", "mg/dL", "Optimal: < 100", true],
  ["VLDL cholesterol", "VLDL", "9", "mg/dL", "2-30", false],
]);
const S021 = lab("2025-07-05", [
  ["Fasting blood glucose", "Plasma Glucose (F)", "84", "mg/dL", "(70 - 100)", false],
  ["Post-prandial blood glucose", "PPBS", "162", "mg/dL", "70 - 140", true],
  ["HbA1c", "Glycosylated Haemoglobin", "7.1", "%", "< 5.7", true],
  ["Total cholesterol", "Cholesterol, Total", "90", "mg/dL", "< 200", false],
  ["Triglycerides", "Triglycerides", "130", "mg/dL", "< 150", false],
  ["HDL cholesterol", "HDL Cholesterol", "86", "mg/dL", ">40", false],
  ["LDL cholesterol", "LDL-C (Calculated)", "126", "mg/dL", "Optimal: < 100", true],
  ["VLDL cholesterol", "VLDL", "19", "mg/dL", "2 - 30", false],
]);
const S020 = lab("2025-04-06", [
  ["Fasting blood glucose", "Plasma Glucose (F)", "83", "mg/dL", "(70 - 100)", false],
  ["Post-prandial blood glucose", "Plasma Glucose (PP)", "113", "mg/dL", "(70 - 140)", false],
  ["HbA1c", "HbA1c", "7.8", "%", "< 5.7", true],
  ["Total cholesterol", "Cholesterol, Total", "167", "mg/dL", "Desirable: < 200", false],
  ["Triglycerides", "S. Triglycerides", "120", "mg/dL", "< 150", false],
  ["HDL cholesterol", "HDL-C", "65", "mg/dL", ">40", false],
  ["LDL cholesterol", "LDL-C (Calculated)", "148", "mg/dL", "< 100", true],
  ["VLDL cholesterol", "VLDL", "15", "mg/dL", "2 - 30", false],
]);
const SERIES = [S022, S021, S020];

describe("trendsOf", () => {
  it("makes one trend per Catalogue test on 2 or more Reports, in the order of the latest Report", () => {
    expect(trendsOf(SERIES).map((t) => t.test)).toEqual([
      "Fasting blood glucose",
      "Post-prandial blood glucose",
      "HbA1c",
      "Total cholesterol",
      "Triglycerides",
      "HDL cholesterol",
      "LDL cholesterol",
      "VLDL cholesterol",
    ]);
  });

  it("puts each trend's values oldest first, whatever each Report printed as the name", () => {
    const hba1c = trendsOf(SERIES).find((t) => t.test === "HbA1c")!;
    expect(hba1c.unit).toBe("%");
    expect(hba1c.points.map((p) => [p.date, p.value])).toEqual([
      ["2025-04-06", 7.8],
      ["2025-07-05", 7.1],
      ["2025-10-03", 6.4],
    ]);
  });

  it("marks abnormal points with the reason in words", () => {
    const trends = trendsOf(SERIES);
    const ldl = trends.find((t) => t.test === "LDL cholesterol")!;
    expect(ldl.points.map((p) => p.flag)).toEqual([
      "Flagged on the report",
      "Flagged on the report",
      "Flagged on the report",
    ]);
    const hdl = trends.find((t) => t.test === "HDL cholesterol")!;
    expect(hdl.points.every((p) => p.flag === null)).toBe(true);
  });

  it("says whether a marked value is above or below its printed range", () => {
    const pp = trendsOf(SERIES).find((t) => t.test === "Post-prandial blood glucose")!;
    expect(pp.points.map((p) => [p.valueText, p.flag, p.direction])).toEqual([
      ["113", null, null],
      ["162", "Flagged on the report", "above"],
      ["55", "Flagged on the report", "below"],
    ]);
  });

  it("shades the range printed on the latest Report", () => {
    const trends = trendsOf(SERIES);
    const ldl = trends.find((t) => t.test === "LDL cholesterol")!;
    expect(ldl.range).toEqual({ low: null, high: 100 });
    expect(ldl.rangeText).toBe("Optimal: < 100");
    expect(trends.find((t) => t.test === "HDL cholesterol")!.range).toEqual({
      low: 40,
      high: null,
    });
    expect(trends.find((t) => t.test === "Fasting blood glucose")!.range).toEqual({
      low: 70,
      high: 100,
    });
  });

  it("leaves out a test found on only one Report", () => {
    const once = lab("2025-11-01", [
      ["TSH", "TSH", "2.1", "µIU/mL", "0.27-4.20", false],
    ]);
    expect(trendsOf([once, ...SERIES]).map((t) => t.test)).not.toContain("TSH");
  });

  it("needs 2 Reports, not 2 values on one Report", () => {
    const twice = lab("2025-11-01", [
      ["Urea", "Urea", "30", "mg/dL", "17 - 43", false],
      ["Urea", "Blood urea", "31", "mg/dL", "17 - 43", false],
    ]);
    expect(trendsOf([twice])).toEqual([]);
  });

  it("leaves out unmatched tests, undated Reports and values that are not numbers", () => {
    const unmatched = (date: string) =>
      report({
        report_date: date,
        findings: [testFinding({ catalogue_test: null, test_as_printed: "Odd test" })],
      });
    const undated = report({ ...S020, id: "undated", report_date: null });
    const words = lab("2025-12-01", [
      ["HbA1c", "HbA1c", "Pending", "%", "< 5.7", false],
    ]);

    const trends = trendsOf([words, unmatched("2025-01-01"), unmatched("2025-02-01"), ...SERIES, undated]);
    expect(trends.map((t) => t.test)).not.toContain("Odd test");
    expect(trends.find((t) => t.test === "HbA1c")!.points).toHaveLength(3);
  });

  it("never mixes units: only the latest unit's values are plotted", () => {
    const mmol = lab("2025-12-01", [
      ["Fasting blood glucose", "FBS", "5.2", "mmol/L", "3.9 - 5.6", false],
    ]);
    const glucose = trendsOf([mmol, ...SERIES]).find(
      (t) => t.test === "Fasting blood glucose",
    );
    // One mmol/L value is not a trend, so the three mg/dL ones can't be shown under it.
    expect(glucose).toBeUndefined();
  });

  it("plots a value the Patient corrected", () => {
    const corrected = report({
      ...S022,
      findings: S022.findings.map((f) =>
        f.kind === "test" && f.catalogue_test === "HbA1c"
          ? {
              ...f,
              corrections: [
                {
                  field: "value_as_printed" as const,
                  original_value: "6.4",
                  corrected_value: "6.2",
                  corrected_at: "2026-12-06T10:00:00+05:30",
                },
              ],
            }
          : f,
      ),
    });
    const hba1c = trendsOf([corrected, S021, S020]).find((t) => t.test === "HbA1c")!;
    expect(hba1c.points.at(-1)!.value).toBe(6.2);
    expect(hba1c.points.at(-1)!.corrected).toBe(true);
  });

  it("judges a corrected value against its printed range, not the report's flag", () => {
    const corrected = report({
      ...S022,
      findings: S022.findings.map((f) =>
        f.kind === "test" && f.catalogue_test === "LDL cholesterol"
          ? {
              ...f,
              corrections: [
                {
                  field: "value_as_printed" as const,
                  original_value: "104",
                  corrected_value: "94",
                  corrected_at: "2026-12-06T10:00:00+05:30",
                },
              ],
            }
          : f,
      ),
    });
    const ldl = trendsOf([corrected, S021, S020]).find((t) => t.test === "LDL cholesterol")!;
    expect(ldl.points.at(-1)).toMatchObject({ value: 94, flag: null, direction: null });
  });
});

describe("parseRange", () => {
  it.each([
    ["(70 - 100)", { low: 70, high: 100 }],
    ["12.0-15.5", { low: 12, high: 15.5 }],
    ["2 – 30", { low: 2, high: 30 }],
    ["< 5.7", { low: null, high: 5.7 }],
    ["Non-diabetic: < 5.7", { low: null, high: 5.7 }],
    ["≤ 200", { low: null, high: 200 }],
    ["Up to 40", { low: null, high: 40 }],
    [">40", { low: 40, high: null }],
    ["> 30.0", { low: 30, high: null }],
  ])("reads %s", (printed, expected) => {
    expect(parseRange(printed)).toEqual(expected);
  });

  it.each([null, "", "Negative", "Male: 13-17 Female: 12-15", "See note"])(
    "shades nothing for %s",
    (printed) => {
      expect(parseRange(printed)).toBeNull();
    },
  );
});

describe("yAxis", () => {
  it.each([
    // HbA1c 7.8 -> 6.4, range < 5.7
    [[7.8, 7.1, 6.4], { low: null, high: 5.7 }, [5, 6, 7, 8]],
    // Post-prandial glucose, 55 to 162, range 70-140
    [[113, 162, 55], { low: 70, high: 140 }, [50, 100, 150, 200]],
    // Fasting glucose 83-93, range 70-100
    [[83, 84, 93], { low: 70, high: 100 }, [70, 80, 90, 100]],
    // LDL 148 -> 104, all above "< 100": one more step down so the range shows
    [[148, 126, 104], { low: null, high: 100 }, [80, 100, 120, 140, 160]],
    // HDL all below "> 40": one more step up
    [[30, 35], { low: 40, high: null }, [30, 35, 40, 45]],
    // No range, one flat value
    [[5, 5], null, [4, 5, 6]],
  ] as const)("spans %j and the range on round ticks", (values, range, ticks) => {
    expect(yAxis([...values], range)).toEqual({
      domain: [ticks[0], ticks.at(-1)],
      ticks,
    });
  });
});

describe("parseValue", () => {
  it.each([
    ["7.8", 7.8],
    ["104", 104],
    ["1,50,000", 150000],
    [" 0.33 ", 0.33],
  ])("reads %s", (printed, expected) => {
    expect(parseValue(printed)).toBe(expected);
  });

  it.each(["<0.5", "Positive", "", "7.8 H", "Nil"])("does not plot %s", (printed) => {
    expect(parseValue(printed)).toBeNull();
  });
});
