"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { UPLOADS, matchFile, SAMPLE_SERIES } from "../_lib/corpus";
import type { Lang } from "../_lib/summary";
import { UploadStep } from "./upload-step";
import { ProcessingOverlay, PROCESSING_STEPS } from "./processing-overlay";
import { ResultsStep } from "./results-step";
import { TimelineStep } from "./timeline-step";
import { ShareStep } from "./share-step";
import { EmergencyStep } from "./emergency-step";

export type View = "upload" | "results" | "timeline" | "share" | "emergency";

const STEPS: [View, string][] = [
  ["upload", "Upload"],
  ["results", "Results"],
  ["timeline", "Timeline"],
  ["share", "Doctor share"],
  ["emergency", "Emergency"],
];

const STEP_MS = 380;

export const Demo = () => {
  const [uploads, setUploads] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<View>("upload");
  const [lang, setLang] = useState<Lang>("en");
  const [notice, setNotice] = useState("");
  const [processing, setProcessing] = useState<{ count: number; done: number } | null>(null);
  const timers = useRef<number[]>([]);

  const go = (v: View) => {
    setView(v);
    window.scrollTo(0, 0);
  };

  const ingest = (ids: string[], unknown: string[] = []) => {
    const notes: string[] = [];
    const next = [...uploads];
    const added: string[] = [];
    for (const id of ids) {
      const u = UPLOADS[id]!;
      const dup = next.find((x) => {
        const o = UPLOADS[x]!;
        return (
          x === id ||
          o.sig === u.sig ||
          (u.kind === "exact_duplicate" &&
            o.reports[0]!.date === u.reports[0]!.date &&
            o.reports[0]!.patient.name === u.reports[0]!.patient.name)
        );
      });
      if (dup) {
        notes.push(
          `${u.file} is already in your records (same as ${UPLOADS[dup]!.file}), so it was not added twice.`,
        );
        continue;
      }
      next.push(id);
      added.push(id);
    }
    if (unknown.length)
      notes.push(`${unknown.join(", ")}: this demo only reads the MediSynth sample reports.`);
    setNotice(notes.join(" "));
    if (!added.length) return;

    // The newest report in the batch is the one shown first.
    added.sort((a, b) =>
      UPLOADS[a]!.reports[0]!.date.localeCompare(UPLOADS[b]!.reports[0]!.date),
    );
    setUploads(next);
    setSel(added[added.length - 1]!);

    timers.current.forEach(clearTimeout);
    setProcessing({ count: added.length, done: 0 });
    timers.current = PROCESSING_STEPS.map((_, i) =>
      window.setTimeout(
        () => setProcessing((p) => (p ? { ...p, done: i + 1 } : p)),
        350 + i * STEP_MS,
      ),
    );
    timers.current.push(
      window.setTimeout(
        () => {
          setProcessing(null);
          go("results");
        },
        350 + PROCESSING_STEPS.length * STEP_MS + 250,
      ),
    );
  };

  const onFiles = (files: FileList | File[]) => {
    const ids: string[] = [];
    const unknown: string[] = [];
    for (const f of Array.from(files)) {
      const id = matchFile(f);
      if (id) ids.push(id);
      else unknown.push(f.name);
    }
    ingest(ids, unknown);
  };

  const addSample = () => ingest(SAMPLE_SERIES.filter((id) => !uploads.includes(id)));

  const reset = () => {
    timers.current.forEach(clearTimeout);
    setUploads([]);
    setSel(null);
    setLang("en");
    setNotice("");
    setProcessing(null);
    go("upload");
  };

  const current = sel ?? null;

  return (
    <div className={cn("min-h-screen bg-white text-black")}>
      {/* Step bar, under the landing page's floating NavBar */}
      <div className={cn("sticky top-20 z-40 flex justify-center px-4 print:hidden")}>
        <div
          className={cn(
            "flex flex-wrap items-center gap-0.5 rounded-full border border-neutral-200/80 bg-white/85 p-1.5 text-sm shadow-lg shadow-neutral-900/5 backdrop-blur-md",
          )}
        >
          {STEPS.map(([v, label]) => (
            <button
              key={v}
              disabled={v !== "upload" && !current}
              onClick={() => go(v)}
              className={cn(
                "cursor-pointer rounded-full px-3.5 py-1.5 transition-colors duration-150 disabled:cursor-not-allowed disabled:text-neutral-300",
                view === v
                  ? "bg-neutral-100 font-medium text-neutral-900"
                  : "text-neutral-600 hover:bg-neutral-100/80 hover:text-neutral-900",
              )}
            >
              {label}
            </button>
          ))}
          <button
            onClick={reset}
            title="Clear everything and start again"
            className={cn(
              "ml-1 cursor-pointer rounded-full bg-charcoal-900 px-4 py-1.5 font-medium text-white transition-all duration-150 hover:bg-neutral-800 active:scale-[0.97]",
            )}
          >
            Reset
          </button>
        </div>
      </div>

      <main className={cn("mx-auto max-w-6xl px-4 pt-24 pb-20 sm:px-6 lg:px-8")}>
        {view === "upload" || !current ? (
          <UploadStep onFiles={onFiles} onSample={addSample} notice={notice} />
        ) : view === "results" ? (
          <ResultsStep
            uploads={uploads}
            sel={current}
            onSelect={setSel}
            lang={lang}
            onLang={setLang}
          />
        ) : view === "timeline" ? (
          <TimelineStep
            uploads={uploads}
            sel={current}
            onOpen={(id) => {
              setSel(id);
              go("results");
            }}
            onSample={addSample}
          />
        ) : view === "share" ? (
          <ShareStep uploads={uploads} sel={current} />
        ) : (
          <EmergencyStep uploads={uploads} sel={current} />
        )}
      </main>

      {processing && <ProcessingOverlay count={processing.count} done={processing.done} />}
    </div>
  );
};
