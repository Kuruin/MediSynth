"use client";

import { type ReactNode, useState } from "react";
import type {
  Correction,
  FindingField,
  Language,
  PatientSummary,
  ReportType,
  TimelineData,
  TimelineFinding,
  TimelineMedication,
  TimelineReport,
  TimelineTest,
} from "@/lib/api/client";
import { formatReportDate } from "@/lib/dates";

/*
 * The Timeline (GLOSSARY): a Patient's Reports, newest Report date first,
 * each with its Findings exactly as printed, and the Patient's latest
 * Correction of any field marked "Corrected by patient" beside the printed
 * value. Read-only by default, so the
 * Doctor record view and the Share link view render it as is; the Patient's
 * screen adds the original-file button (`onOpenFile`) and per-Finding actions
 * (`findingActions`, for correct/delete).
 */

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  lab_report: "Lab report",
  prescription: "Prescription",
  discharge_summary: "Discharge summary",
  imaging_report: "Imaging report",
  other: "Other report",
};

export const FINDING_FIELD_LABELS: Record<FindingField, string> = {
  test_as_printed: "Test",
  value_as_printed: "Value",
  unit: "Unit",
  range_as_printed: "Range",
  name_as_printed: "Medicine",
  dose: "Dose",
  frequency: "Frequency",
  duration: "Duration",
  instructions: "Instructions",
};

/** A field as the Timeline shows it: the latest Correction, else as printed. */
export function shownValue(
  finding: TimelineFinding,
  field: FindingField,
): string | null {
  const corrected = finding.corrections.find((c) => c.field === field);
  if (corrected) return corrected.corrected_value;
  return (finding as unknown as Record<FindingField, string | null>)[field];
}

const SUMMARY_LANGUAGES: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "हिंदी" },
  { value: "mr", label: "मराठी" },
];

/** Under every Patient summary, in its language. Hindi and Marathi: have a native speaker check. */
const SUMMARY_NOTE: Record<Language, string> = {
  en: "Written automatically from this report, so it can be wrong. The values below are as printed.",
  hi: "यह सारांश इस रिपोर्ट से अपने आप लिखा गया है, इसलिए इसमें गलती हो सकती है। नीचे दिए गए मान रिपोर्ट में छपे अनुसार हैं।",
  mr: "हा सारांश या रिपोर्टवरून आपोआप लिहिला आहे, त्यामुळे त्यात चूक असू शकते. खालील मूल्ये रिपोर्टमध्ये छापल्याप्रमाणे आहेत.",
};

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
  summaryLanguage = "en",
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
  /** The language Patient summaries open in (the Patient's preferred one). */
  summaryLanguage?: Language;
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
                summaryLanguage={summaryLanguage}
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
  summaryLanguage,
}: {
  report: TimelineReport;
  onOpenFile?: (report: TimelineReport) => void;
  opening: boolean;
  findingActions?: (
    finding: TimelineFinding,
    report: TimelineReport,
  ) => ReactNode;
  summaryLanguage: Language;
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
      {report.patient_summary ? (
        <SummaryPanel
          id={`${headingId}-summary`}
          summary={report.patient_summary}
          initialLanguage={summaryLanguage}
          reportName={REPORT_TYPE_LABELS[report.report_type]}
        />
      ) : null}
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

/**
 * The Patient summary (GLOSSARY) in the language picked: a plain-language
 * explanation written by the extractor, so it says it can be wrong.
 */
function SummaryPanel({
  id,
  summary,
  initialLanguage,
  reportName,
}: {
  id: string;
  summary: PatientSummary;
  initialLanguage: Language;
  reportName: string;
}) {
  // Each Report's own switch: picking a language here changes nothing elsewhere.
  const [language, setLanguage] = useState(initialLanguage);
  const devanagari = language !== "en";
  return (
    <section
      aria-labelledby={id}
      className="mt-3 flex flex-col gap-2 rounded-xl bg-surface-soft p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="text-base font-semibold text-ink">
          Summary
        </h3>
        <div
          role="group"
          aria-label={`Summary language, ${reportName}`}
          className="flex gap-1 rounded-full border border-line bg-surface p-1"
        >
          {SUMMARY_LANGUAGES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              lang={value}
              aria-pressed={language === value}
              onClick={() => setLanguage(value)}
              className={`min-h-11 min-w-11 rounded-full px-3 font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:outline-none ${
                value === "en" ? "text-sm" : "font-devanagari text-base"
              } ${
                language === value
                  ? "bg-ink text-surface"
                  : "text-ink hover:bg-surface-soft"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p
        lang={language}
        className={`text-base text-ink ${devanagari ? "font-devanagari leading-relaxed" : ""}`}
      >
        {summary[language]}
      </p>
      <p
        lang={language}
        className={`text-sm text-ink-body ${devanagari ? "font-devanagari leading-relaxed" : ""}`}
      >
        {SUMMARY_NOTE[language]}
      </p>
    </section>
  );
}

/** Why a value is marked, in words: the flag is never shown by colour alone. */
function abnormalLabel(f: TimelineTest): string | null {
  if (f.flagged_on_report) return "Flagged on the report";
  if (f.abnormal_vs_range) return "Outside the printed range";
  return null;
}

/** "Corrected by patient", with what the Report printed for each field. */
function CorrectionNote({ corrections }: { corrections: Correction[] }) {
  if (corrections.length === 0) return null;
  return (
    <div className="flex flex-col gap-0.5 text-sm text-ink-body">
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-surface-soft px-2.5 py-0.5 font-medium text-ink">
        <span aria-hidden="true">✎</span>
        Corrected by patient
      </span>
      {corrections.map((c) => (
        <span key={c.field}>
          {`On the report: ${FINDING_FIELD_LABELS[c.field]} ${c.original_value ?? "(blank)"}`}
        </span>
      ))}
    </div>
  );
}

function TestRow({ finding: f }: { finding: TimelineTest }) {
  const flag = abnormalLabel(f);
  const value = [shownValue(f, "value_as_printed"), shownValue(f, "unit")]
    .filter(Boolean)
    .join(" ");
  const range = shownValue(f, "range_as_printed");
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-base text-ink">
          {shownValue(f, "test_as_printed")}
        </span>
        <span
          className={`text-base font-semibold tabular-nums ${flag ? "text-accent-strong" : "text-ink"}`}
        >
          {value}
        </span>
      </div>
      {range ? (
        <span className="text-sm text-ink-body">Range: {range}</span>
      ) : null}
      {flag ? (
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent-tint px-2.5 py-0.5 text-sm font-medium text-accent-strong">
          <span aria-hidden="true">⚠</span>
          {flag}
        </span>
      ) : null}
      <CorrectionNote corrections={f.corrections} />
    </div>
  );
}

function MedicationRow({ finding: f }: { finding: TimelineMedication }) {
  const details: [string, string | null][] = (
    ["dose", "frequency", "duration", "instructions"] as const
  ).map((field) => [FINDING_FIELD_LABELS[field], shownValue(f, field)]);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-base font-semibold text-ink">
        {shownValue(f, "name_as_printed")}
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
      <CorrectionNote corrections={f.corrections} />
    </div>
  );
}
