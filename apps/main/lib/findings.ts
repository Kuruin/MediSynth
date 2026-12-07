import type { FindingField, TimelineFinding, TimelineTest } from "@/lib/api/client";

/** A field as the record views show it: the latest Correction, else as printed. */
export function shownValue(
  finding: TimelineFinding,
  field: FindingField,
): string | null {
  const corrected = finding.corrections.find((c) => c.field === field);
  if (corrected) return corrected.corrected_value;
  return (finding as unknown as Record<FindingField, string | null>)[field];
}

/** Why a value is marked, in words: the flag is never shown by colour alone. */
export function abnormalLabel(f: TimelineTest): string | null {
  if (f.flagged_on_report) return "Flagged on the report";
  if (f.abnormal_vs_range) return "Outside the printed range";
  return null;
}
