"use client";

import type { ReactNode } from "react";
import type {
  ReportType,
  TimelineData,
  TimelineFinding,
  TimelineMedication,
  TimelineReport,
  TimelineTest,
} from "@/lib/api/client";

/*
 * The Timeline (GLOSSARY): a Patient's Reports, newest Report date first,
 * each with its Findings exactly as printed. Read-only by default, so the
 * Doctor record view and the Share link view render it as is; the Patient's
 * screen adds the original-file button (`onOpenFile`) and per-Finding actions
 * (`findingActions`, for correct/delete).
 */

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  lab_report: "Lab report",
  prescription: "Prescription",
  discharge_summary: "Discharge summary",
  imaging_report: "Imaging report",
  other: "Other document",
};

const reportDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-02-14" -> "14 Feb 2026" (a calendar date: no time zone shift). */
export function formatReportDate(date: string): string {
  return reportDate.format(new Date(`${date}T00:00:00Z`));
}

/** Shown on every record view (spec #23 §9). */
export function RecordDisclaimer() {
  return (
    <p className="rounded-xl bg-surface-soft px-4 py-3 text-sm text-ink-body">
      MediSynth organises records and is not a diagnostic tool. Ask a doctor
      what the results mean.
    </p>
  );
}

export function Timeline({
  timeline,
  onOpenFile,
  openingUploadId = null,
  findingActions,
  emptyText = "No reports yet. Processed uploads will appear here.",
  listLabel = "Reports",
}: {
  timeline: TimelineData;
  /** Adds an "Open the original file" button to each Report. */
  onOpenFile?: (report: TimelineReport) => void;
  /** The Upload whose file is being opened, to show progress. */
  openingUploadId?: string | null;
  /** Extra controls under a Finding (e.g. correct, delete). */
  findingActions?: (
    finding: TimelineFinding,
    report: TimelineReport,
  ) => ReactNode;
  emptyText?: string;
  /** The accessible name of the list ("Your reports" on the Patient's own). */
  listLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <RecordDisclaimer />
      {timeline.reports.length === 0 ? (
        <p className="text-ink-body">{emptyText}</p>
      ) : (
        <ol aria-label={listLabel} className="flex flex-col gap-4">
          {timeline.reports.map((r) => (
            <li key={r.id}>
              <ReportCard
                report={r}
                onOpenFile={onOpenFile}
                opening={openingUploadId === r.upload_id}
                findingActions={findingActions}
              />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ReportCard({
  report,
  onOpenFile,
  opening,
  findingActions,
}: {
  report: TimelineReport;
  onOpenFile?: (report: TimelineReport) => void;
  opening: boolean;
  findingActions?: (
    finding: TimelineFinding,
    report: TimelineReport,
  ) => ReactNode;
}) {
  const headingId = `report-${report.id}`;
  return (
    <article
      aria-labelledby={headingId}
      className="rounded-2xl border border-line bg-surface p-4"
    >
      <header className="flex flex-col gap-0.5">
        <h2 id={headingId} className="text-lg font-semibold text-ink">
          {REPORT_TYPE_LABELS[report.report_type]}
        </h2>
        {report.report_date ? (
          <time
            dateTime={report.report_date}
            className="text-sm text-ink-body tabular-nums"
          >
            {formatReportDate(report.report_date)}
          </time>
        ) : (
          <span className="text-sm text-ink-body">No date on the report</span>
        )}
      </header>
      {report.findings.length > 0 ? (
        <ul className="mt-3 flex flex-col divide-y divide-line border-t border-line">
          {report.findings.map((f) => (
            <li key={f.id} className="py-3">
              {f.kind === "test" ? (
                <TestRow finding={f} />
              ) : (
                <MedicationRow finding={f} />
              )}
              {findingActions ? findingActions(f, report) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {onOpenFile ? (
        <button
          type="button"
          disabled={opening}
          onClick={() => onOpenFile(report)}
          className="mt-3 min-h-12 w-full rounded-full border border-line-strong bg-surface px-5 text-base font-semibold text-ink transition-colors hover:bg-surface-soft focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none disabled:opacity-60 sm:w-auto"
        >
          {opening ? "Opening…" : "Open the original file"}
        </button>
      ) : null}
    </article>
  );
}

/** Why a value is marked, in words: the flag is never shown by colour alone. */
function abnormalLabel(f: TimelineTest): string | null {
  if (f.flagged_on_report) return "Flagged on the report";
  if (f.abnormal_vs_range) return "Outside the printed range";
  return null;
}

function TestRow({ finding: f }: { finding: TimelineTest }) {
  const flag = abnormalLabel(f);
  const value = [f.value_as_printed, f.unit].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-base text-ink">{f.test_as_printed}</span>
        <span
          className={`text-base font-semibold tabular-nums ${flag ? "text-accent-strong" : "text-ink"}`}
        >
          {value}
        </span>
      </div>
      {f.range_as_printed ? (
        <span className="text-sm text-ink-body">
          Range: {f.range_as_printed}
        </span>
      ) : null}
      {flag ? (
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent-tint px-2.5 py-0.5 text-sm font-medium text-accent-strong">
          <span aria-hidden="true">⚠</span>
          {flag}
        </span>
      ) : null}
    </div>
  );
}

function MedicationRow({ finding: f }: { finding: TimelineMedication }) {
  const details: [string, string | null][] = [
    ["Dose", f.dose],
    ["Frequency", f.frequency],
    ["Duration", f.duration],
    ["Instructions", f.instructions],
  ];
  return (
    <div className="flex flex-col gap-1">
      <span className="text-base font-semibold text-ink">
        {f.name_as_printed}
      </span>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
        {details
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-body">{`${label}: `}</dt>
              <dd className="text-ink">{value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}
