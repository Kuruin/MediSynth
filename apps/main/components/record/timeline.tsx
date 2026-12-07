"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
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
import { abnormalLabel, shownValue } from "@/lib/findings";
import { parseRange, parseValue, type Range, trendsOf } from "@/lib/trends";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FindingRow, type FindingStatus } from "@/components/ui/finding-row";
import { IconExternal, IconInfo } from "@/components/ui/icons";
import { StatusTag } from "@/components/ui/status-tag";
import { Trends } from "@/components/record/trends";
import { Morph } from "@/components/ui/morph";

/*
 * The Timeline (GLOSSARY): a Patient's Reports, newest Report date first,
 * each with its Findings exactly as printed, and the Patient's latest
 * Correction of any field marked "Corrected by patient" beside the printed
 * value, and a trend chart for each test on 2 or more Reports. Read-only by
 * default, so the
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

/** Shown on every record view (spec #23 §9), quietly. */
export function RecordDisclaimer() {
  return (
    <p className="flex items-start gap-3 rounded-control bg-subtle px-4 py-3 text-label font-normal text-body">
      <IconInfo size={20} className="mt-0.5 text-muted" />
      <span>
        MediSynth organises records and is not a diagnostic tool. Ask a doctor
        what the results mean.
      </span>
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
    <div className="flex flex-col gap-12">
      <RecordDisclaimer />
      <Trends trends={trendsOf(timeline.reports)} />
      {timeline.reports.length === 0 ? (
        <div className="rounded-tile bg-subtle p-6 text-body sm:p-8">{emptyText}</div>
      ) : (
        <ol aria-label={listLabel} className="flex flex-col gap-6">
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
  const flagged = report.findings.filter(
    (f) => f.kind === "test" && abnormalLabel(f),
  ).length;
  return (
    <article
      aria-labelledby={headingId}
      className="flex flex-col gap-6 rounded-tile border border-border bg-canvas p-5 sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex flex-col gap-1">
          <h2 id={headingId} className="text-heading text-ink">
            {REPORT_TYPE_LABELS[report.report_type]}
          </h2>
          {report.report_date ? (
            <time
              dateTime={report.report_date}
              className="text-label font-normal text-muted tabular-nums"
            >
              {formatReportDate(report.report_date)}
            </time>
          ) : (
            <span className="text-label font-normal text-muted">
              No date on the report
            </span>
          )}
        </div>
        {flagged > 0 ? (
          <StatusTag tone="flagged">
            {flagged === 1 ? "1 value to look at" : `${flagged} values to look at`}
          </StatusTag>
        ) : null}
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
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {report.findings.map((f) => (
            <li key={f.id} className="py-6">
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
        <Button
          variant="secondary"
          loading={opening}
          onClick={() => onOpenFile(report)}
          className="w-full sm:w-fit"
        >
          {opening ? null : <IconExternal size={20} />}
          <Morph>{opening ? "Opening…" : "Open the original file"}</Morph>
        </Button>
      ) : null}
    </article>
  );
}

/**
 * The Patient summary (GLOSSARY) in the language picked: a plain-language
 * explanation written by the extractor, so it says it can be wrong. The
 * switch is a segmented control with a sliding pill (recipe 16).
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
  const bar = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = bar.current;
    const p = pill.current;
    if (!el || !p) return;
    const place = (animate: boolean) => {
      const tab = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!tab) return;
      const prev = p.style.transition;
      if (!animate) p.style.transition = "none";
      p.style.transform = `translateX(${tab.offsetLeft}px)`;
      p.style.width = `${tab.offsetWidth}px`;
      if (!animate) {
        void p.offsetWidth;
        p.style.transition = prev;
      }
    };
    place(p.dataset.placed === "1");
    p.dataset.placed = "1";
    const onResize = () => place(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [language]);

  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 rounded-tile bg-subtle p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={id} className="text-body-lg font-semibold text-ink">
          Summary
        </h3>
        <div
          ref={bar}
          role="group"
          aria-label={`Summary language, ${reportName}`}
          className="t-tabs bg-canvas"
        >
          <span ref={pill} aria-hidden="true" className="t-tabs-pill bg-subtle" />
          {SUMMARY_LANGUAGES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              lang={value}
              aria-pressed={language === value}
              onClick={() => setLanguage(value)}
              className={cn(
                "t-tab inline-flex min-h-9 min-w-11 items-center justify-center rounded-tag px-3 pointer-coarse:min-h-11 text-base font-medium",
                value !== "en" && "font-devanagari",
                language === value ? "text-ink" : "text-muted hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p
        lang={language}
        className={cn(
          "max-w-reading text-body-lg text-ink",
          devanagari && "font-devanagari",
        )}
      >
        {summary[language]}
      </p>
      <p
        lang={language}
        className={cn(
          "max-w-reading text-label font-normal text-muted",
          devanagari && "font-devanagari",
        )}
      >
        {SUMMARY_NOTE[language]}
      </p>
    </section>
  );
}

/** "Corrected by patient", with what the Report printed for each field. */
function CorrectionNote({ corrections }: { corrections: Correction[] }) {
  if (corrections.length === 0) return null;
  return (
    <div className="flex flex-col items-start gap-1 text-label font-normal text-muted">
      <StatusTag tone="info">Corrected by patient</StatusTag>
      {corrections.map((c) => (
        <span key={c.field} className="tabular-nums">
          {`On the report: ${FINDING_FIELD_LABELS[c.field]} ${c.original_value ?? "(blank)"}`}
        </span>
      ))}
    </div>
  );
}

/** The tone of a test's status: above or below its range when that reads as numbers. */
function statusOf(
  f: TimelineTest,
  value: number | null,
  range: Range | null,
): FindingStatus | null {
  const flag = abnormalLabel(f);
  const side =
    value === null || !range
      ? null
      : range.high !== null && value > range.high
        ? "above"
        : range.low !== null && value < range.low
          ? "below"
          : null;
  if (flag) return { tone: side ?? "flagged", label: flag };
  if (value !== null && range && !side) return { tone: "normal", label: "In range" };
  return null;
}

function TestRow({ finding: f }: { finding: TimelineTest }) {
  const printed = shownValue(f, "test_as_printed") ?? "";
  const valueText = shownValue(f, "value_as_printed") ?? "";
  const unit = shownValue(f, "unit");
  const rangeText = shownValue(f, "range_as_printed");
  const numeric = parseValue(valueText);
  const range = parseRange(rangeText);
  const status = statusOf(f, numeric, range);
  return (
    <FindingRow
      name={f.catalogue_test ?? printed}
      printedName={printed}
      value={valueText}
      unit={unit}
      numeric={numeric}
      range={range}
      rangeText={rangeText}
      status={status}
      meta={
        status && (status.tone === "above" || status.tone === "below") ? (
          <span>{status.tone === "above" ? "Above the range" : "Below the range"}</span>
        ) : null
      }
    >
      <CorrectionNote corrections={f.corrections} />
    </FindingRow>
  );
}

function MedicationRow({ finding: f }: { finding: TimelineMedication }) {
  const details: [string, string | null][] = (
    ["dose", "frequency", "duration", "instructions"] as const
  ).map((field) => [FINDING_FIELD_LABELS[field], shownValue(f, field)]);
  return (
    <div className="flex flex-col gap-3">
      <span className="text-body-lg font-semibold text-ink">
        {shownValue(f, "name_as_printed")}
      </span>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        {details
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted">{`${label}: `}</dt>
              <dd className="text-ink">{value}</dd>
            </div>
          ))}
      </dl>
      <CorrectionNote corrections={f.corrections} />
    </div>
  );
}
