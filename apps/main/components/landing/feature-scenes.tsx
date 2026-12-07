"use client";

import { motion, useReducedMotion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { IconCheck, IconCopy, IconUser } from "@/components/ui/icons";
import { Morph } from "@/components/ui/morph";
import { StatusTag } from "@/components/ui/status-tag";
import { MarkerIcon, RangeChart } from "@/components/record/range-chart";
import { cn } from "@/lib/utils";
import { Devanagari } from "./ui";

/*
 * The small scene at the top of each Features card: a piece of the real app,
 * drawn with the app's own components. A scene steps through its states only
 * while it is on screen, and holds still on its first state when the system
 * asks for reduced motion. Changing words morph with torph (components/ui/morph).
 * Scenes are decoration beside each card's heading, so they're hidden from
 * screen readers; the heading and line below say the same thing in words.
 */

/** Steps 0..count-1 every `ms` while `ref` is on screen; 0 under reduced motion. */
function useSteps(count: number, ms: number) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setVisible(Boolean(e?.isIntersecting)), {
      threshold: 0.4,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || reduce) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % count), ms);
    return () => window.clearInterval(id);
  }, [visible, reduce, count, ms]);

  return { ref, step: reduce ? 0 : step };
}

/** The scene's area at the top of a card. No box of its own: the card is the only frame. */
function Stage({
  children,
  className,
  stageRef,
}: {
  children: ReactNode;
  className?: string;
  stageRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={stageRef}
      aria-hidden="true"
      className={cn(
        "relative flex h-60 items-center justify-center px-5 pt-5 sm:px-6 sm:pt-6",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Lays out a scene's content. Deliberately unboxed, so there's no card inside the card. */
function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "w-full",
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ── 1. Every result over time ─────────────────────────────────────────── */

type TrendExample = {
  test: string;
  unit: string;
  range: { low: number; high: number };
  rangeText: string;
  y: { min: number; max: number; ticks: number[] };
  points: { time: number; value: number; label: string }[];
};

const t = (y: number, m: number) => Date.UTC(y, m, 10);

/** Three tests the card steps through; each redraws its line from the left. */
const TRENDS: TrendExample[] = [
  {
    test: "Fasting glucose",
    unit: "mg/dL",
    range: { low: 70, high: 100 },
    rangeText: "Normal 70–100",
    y: { min: 60, max: 135, ticks: [60, 85, 110, 135] },
    points: [
      { time: t(2024, 1), value: 98, label: "Feb 2024" },
      { time: t(2024, 7), value: 112, label: "Aug 2024" },
      { time: t(2025, 1), value: 126, label: "Feb 2025" },
      { time: t(2025, 7), value: 108, label: "Aug 2025" },
      { time: t(2026, 1), value: 96, label: "Feb 2026" },
    ],
  },
  {
    test: "HbA1c",
    unit: "%",
    range: { low: 4, high: 5.6 },
    rangeText: "Normal 4–5.6",
    y: { min: 4, max: 8, ticks: [4, 5, 6, 7, 8] },
    points: [
      { time: t(2024, 3), value: 7.8, label: "Apr 2024" },
      { time: t(2024, 10), value: 7.1, label: "Nov 2024" },
      { time: t(2025, 5), value: 6.4, label: "Jun 2025" },
      { time: t(2026, 0), value: 5.5, label: "Jan 2026" },
    ],
  },
  {
    test: "Vitamin D",
    unit: "ng/mL",
    range: { low: 30, high: 100 },
    rangeText: "Normal 30–100",
    y: { min: 0, max: 105, ticks: [0, 35, 70, 105] },
    points: [
      { time: t(2024, 8), value: 14, label: "Sep 2024" },
      { time: t(2025, 2), value: 22, label: "Mar 2025" },
      { time: t(2025, 9), value: 31, label: "Oct 2025" },
      { time: t(2026, 1), value: 38, label: "Feb 2026" },
    ],
  },
];

function markerFor(value: number, range: { low: number; high: number }) {
  if (value > range.high) return "above" as const;
  if (value < range.low) return "below" as const;
  return null;
}

export function TrendScene() {
  const { ref, step } = useSteps(TRENDS.length, 3600);
  const now = TRENDS[step]!;
  const shapes = (["above", "below"] as const).filter((m) =>
    now.points.some((p) => markerFor(p.value, now.range) === m),
  );
  return (
    <Stage stageRef={ref}>
      <Panel className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-label text-ink">
            <Morph>{now.test}</Morph>
          </span>
          <span className="text-label font-normal text-muted">
            <Morph>{now.unit}</Morph>
          </span>
        </div>
        {/* A new key per test remounts the chart, so its line draws in again. */}
        <RangeChart
          key={now.test}
          animation
          name={now.test}
          points={now.points.map((p) => ({
            time: p.time,
            value: p.value,
            marker: markerFor(p.value, now.range),
          }))}
          range={now.range}
          y={now.y}
          xLabel={(v) => now.points.find((p) => p.time === v)?.label ?? ""}
          className="h-32"
        />
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="size-3 rounded-[3px] border border-success bg-success-bg" />
            <Morph>{now.rangeText}</Morph>
          </span>
          {shapes.map((m) => (
            <span key={m} className="inline-flex items-center gap-2">
              <MarkerIcon shape={m} />
              {m === "above" ? "Above range" : "Below range"}
            </span>
          ))}
        </p>
      </Panel>
    </Stage>
  );
}

/* ── 2. What needs attention stands out ────────────────────────────────── */

const ATTENTION = [
  { value: "126", tone: "above", label: "Above range" },
  { value: "108", tone: "above", label: "Above range" },
  { value: "96", tone: "normal", label: "In range" },
] as const;

export function AttentionScene() {
  const { ref, step } = useSteps(ATTENTION.length, 2200);
  const now = ATTENTION[step]!;
  return (
    <Stage stageRef={ref}>
      <Panel className="flex flex-col divide-y divide-border">
        <Row name="HbA1c" value="6.4" unit="%" tag={<StatusTag tone="above">Above range</StatusTag>} />
        <Row
          name="Fasting glucose"
          value={<Morph>{now.value}</Morph>}
          unit="mg/dL"
          tag={
            <StatusTag tone={now.tone}>
              <Morph>{now.label}</Morph>
            </StatusTag>
          }
        />
        <Row name="Vitamin D" value="18" unit="ng/mL" tag={<StatusTag tone="below">Below range</StatusTag>} />
      </Panel>
    </Stage>
  );
}

function Row({
  name,
  value,
  unit,
  tag,
}: {
  name: string;
  value: ReactNode;
  unit: string;
  tag: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-label text-ink">{name}</span>
        <span className="text-label font-normal text-muted tabular-nums">
          {value} {unit}
        </span>
      </div>
      {tag}
    </div>
  );
}

/* ── 3. Explained in your language ─────────────────────────────────────── */

const LANGUAGES = [
  { code: "en", name: "English", text: "Your report, in plain words" },
  { code: "hi", name: "हिन्दी", text: "आपकी रिपोर्ट, आसान भाषा में" },
  { code: "mr", name: "मराठी", text: "तुमचा रिपोर्ट, सोप्या भाषेत" },
] as const;

export function LanguageScene() {
  const { ref, step } = useSteps(LANGUAGES.length, 2600);
  const now = LANGUAGES[step]!;
  return (
    <Stage stageRef={ref}>
      <Panel className="flex flex-col gap-4">
        <div className="flex gap-1 self-start rounded-control bg-subtle p-1">
          {LANGUAGES.map((l, i) => (
            <span
              key={l.code}
              lang={l.code}
              className={cn(
                "rounded-[5px] px-2.5 py-1 text-label transition-[background-color,color,box-shadow] duration-200 ease-(--ease-out)",
                i === step ? "bg-canvas text-ink shadow-border" : "text-muted",
                l.code !== "en" && "font-devanagari",
              )}
            >
              {l.name}
            </span>
          ))}
        </div>
        <p className="min-h-14 text-body-lg text-ink" lang={now.code}>
          {now.code === "en" ? (
            <Morph>{now.text}</Morph>
          ) : (
            <Devanagari lang={now.code}>
              <Morph>{now.text}</Morph>
            </Devanagari>
          )}
        </p>
      </Panel>
    </Stage>
  );
}

/* ── 4. An Emergency card on your phone ────────────────────────────────── */

const EMERGENCY = [
  { term: "Blood group", detail: "B+" },
  { term: "Allergies", detail: "Penicillin" },
  { term: "Medicines", detail: "Telmisartan" },
];

export function EmergencyScene() {
  // 0: a scan sweeps the QR code. 1: the card opens, its details one by one.
  const { ref, step } = useSteps(2, 2600);
  const reduce = useReducedMotion();
  const open = step === 1 || Boolean(reduce);
  return (
    <Stage stageRef={ref}>
      {/* Side by side, or stacked on the narrowest phones where both don't fit. */}
      <Panel className="flex items-center gap-4 max-[359px]:flex-col max-[359px]:items-start max-[359px]:gap-3">
        {/* A QR stays dark on white in both themes so every scanner reads it. */}
        <div className="relative shrink-0 overflow-hidden rounded-control border border-border bg-white p-2">
          <QRCodeSVG
            value="https://medisynth.health/emergency#example"
            size={76}
            bgColor="#ffffff"
            fgColor="#111110"
          />
          {!open ? (
            <motion.span
              key={`scan-${step}`}
              className="absolute inset-x-0 top-0 h-0.5 bg-danger shadow-[0_0_8px_2px_var(--danger)]"
              initial={{ y: 0, opacity: 0 }}
              animate={{ y: [0, 88, 0], opacity: [0, 1, 1, 0] }}
              transition={{ duration: 2.2, ease: [0.77, 0, 0.175, 1] }}
            />
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-label text-ink">
            <Morph>{open ? "Emergency card" : "Scanning…"}</Morph>
          </span>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-label whitespace-nowrap">
            {EMERGENCY.map((row, i) => (
              <div key={row.term} className="contents">
                <dt className="font-normal text-muted">{row.term}</dt>
                <dd
                  className="font-semibold text-ink transition-[opacity,translate] duration-300 ease-(--ease-out)"
                  style={{
                    opacity: open ? 1 : 0,
                    translate: open ? "0 0" : "0 4px",
                    transitionDelay: open ? `${i * 90}ms` : "0ms",
                  }}
                >
                  {row.detail}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Panel>
    </Stage>
  );
}

/* ── 5. Fix a value that was read wrongly ──────────────────────────────── */

export function CorrectionScene() {
  const { ref, step } = useSteps(2, 2400);
  const corrected = step === 1;
  return (
    <Stage stageRef={ref}>
      <Panel className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-label text-ink">Vitamin D</span>
          <span className="text-base font-semibold text-ink tabular-nums">
            <Morph>{corrected ? "24.6" : "2.46"}</Morph> ng/mL
          </span>
        </div>
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              "text-label font-normal text-muted tabular-nums transition-opacity duration-200 ease-(--ease-out)",
              corrected ? "opacity-100" : "opacity-0",
            )}
          >
            On the report: 2.46
          </span>
          <StatusTag tone={corrected ? "info" : "flagged"}>
            <Morph>{corrected ? "Corrected by you" : "Check this value"}</Morph>
          </StatusTag>
        </div>
      </Panel>
    </Stage>
  );
}

/* ── 6. Share with your doctor ─────────────────────────────────────────── */

export function ShareScene() {
  const { ref, step } = useSteps(2, 2000);
  const copied = step === 1;
  return (
    <Stage stageRef={ref}>
      <Panel className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-subtle text-body">
            <IconUser size={16} />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-label text-ink">Dr. Mehta</span>
            <span className="text-label font-normal text-muted">Access until 31 Dec 2026</span>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-control bg-subtle p-1 ps-3">
          <span className="min-w-0 flex-1 truncate text-label font-normal text-muted">
            medisynth.health/s/k3n…
          </span>
          <span
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-[5px] border border-transparent bg-canvas px-2.5 text-label shadow-border transition-colors duration-200",
              copied ? "text-success" : "text-ink",
            )}
          >
            {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
            <Morph>{copied ? "Link copied" : "Copy link"}</Morph>
          </span>
        </div>
      </Panel>
    </Stage>
  );
}
