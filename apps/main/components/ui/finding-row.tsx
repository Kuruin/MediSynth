import type { ReactNode } from "react";
import { RangeBar } from "@/components/ui/range-bar";
import { StatusTag, type Tone } from "@/components/ui/status-tag";
import type { Range } from "@/lib/trends";
import { cn } from "@/lib/utils";

/*
 * Finding row (docs/design/brief.md §8), phone-first, not a card: rows are
 * divided by 1px borders by their list.
 *   1. the name (18px, 600) and the status tag
 *   2. the test name as printed (label, muted), when it differs
 *   3. the value (28px) beside the range bar
 *   4. the range in words, and anything extra (a change, a correction)
 * The status is in words and an icon, and the marker sits on the bar: never
 * colour alone.
 */

export type FindingStatus = { tone: Tone; label: string };

/** A value and its unit, joined by a non-breaking space so they never split. */
export function withUnit(value: string, unit: string | null | undefined): string {
  return unit ? `${value}\u00a0${unit}` : value;
}

/** Ranges as printed use hyphens; show an en dash (13.0–17.0). */
export function prettyRange(text: string): string {
  return text.replace(/(\d)\s*-\s*(\d)/g, "$1–$2");
}

export function FindingRow({
  name,
  printedName,
  value,
  unit,
  numeric,
  range,
  rangeText,
  status,
  meta,
  children,
  className,
}: {
  name: string;
  printedName?: string | null;
  value: string;
  unit?: string | null;
  /** The value as a number, when it reads as one: places the marker. */
  numeric?: number | null;
  range?: Range | null;
  rangeText?: string | null;
  status?: FindingStatus | null;
  /** Line 4 extras, e.g. "Down 0.4 since Aug 2025". */
  meta?: ReactNode;
  /** Under the row: corrections, actions. */
  children?: ReactNode;
  className?: string;
}) {
  const showBar = range && numeric !== null && numeric !== undefined;
  return (
    <div className={cn("@container flex flex-col gap-2", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col">
          <span className="text-body-lg font-semibold text-ink">{name}</span>
          {printedName && printedName !== name ? (
            <span className="text-label font-normal text-muted">{printedName}</span>
          ) : null}
        </div>
        {status ? <StatusTag tone={status.tone}>{status.label}</StatusTag> : null}
      </div>
      <div className="flex flex-col gap-3 @sm:flex-row @sm:items-center @sm:gap-6">
        <span className="text-value text-ink tabular-nums">
          {value}
          {unit ? "\u00a0" : null}
          {unit ? (
            <span className=" text-label font-normal tracking-normal text-muted">
              {unit}
            </span>
          ) : null}
        </span>
        {showBar ? (
          <RangeBar value={numeric} range={range} className="@sm:max-w-64 @sm:flex-1" />
        ) : null}
      </div>
      {rangeText || meta ? (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal text-muted tabular-nums">
          {rangeText ? <span>{`Range: ${rangeText}`}</span> : null}
          {meta}
        </p>
      ) : null}
      {children}
    </div>
  );
}
