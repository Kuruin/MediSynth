"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  UPLOADS,
  REPORT_TYPE,
  fmtDate,
  patientReports,
  type Finding,
  type Status,
} from "../_lib/corpus";
import { Card, PageHead, PatientLine, Pill, buttonLight } from "./ui";

type Point = { date: string; f: Finding };

const COLOR: Record<Status, string> = { high: "#c2410c", low: "#2563eb", normal: "#15803d" };

const TrendChart = ({ s }: { s: Point[] }) => {
  const W = 720, H = 300, L = 56, R = 48, T = 28, B = 44;
  const last = s[s.length - 1]!.f;
  const { lo, hi } = last;
  const vals = [...s.map((x) => x.f.num!), ...[lo, hi].filter((v): v is number => v != null)];
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  const pad = (max - min || max || 1) * 0.18;
  min = Math.max(0, min - pad);
  max = max + pad;
  const times = s.map((x) => Date.parse(x.date));
  const t0 = Math.min(...times), t1 = Math.max(...times);
  const X = (d: string) => L + (t1 === t0 ? 0.5 : (Date.parse(d) - t0) / (t1 - t0)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const bandTop = Y(hi != null ? Math.min(hi, max) : max);
  const bandBot = Y(lo != null ? Math.max(lo, min) : min);
  const ticks = [0, 1, 2, 3, 4].map((i) => min + ((max - min) * i) / 4);
  const dec = max - min < 10 ? 1 : 0;
  const line = s
    .map((x, i) => `${i ? "L" : "M"}${X(x.date).toFixed(1)},${Y(x.f.num!).toFixed(1)}`)
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={cn("block h-auto w-full font-secondary")}
      role="img"
      aria-label={`Trend of ${last.test}`}
    >
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#f4f4f5" />
          <text x={L - 10} y={Y(v) + 4} textAnchor="end" fontSize={12} fill="#a1a1aa">
            {v.toFixed(dec)}
          </text>
        </g>
      ))}
      <rect
        x={L}
        y={bandTop}
        width={W - L - R}
        height={Math.max(0, bandBot - bandTop)}
        fill="#15803d"
        opacity={0.08}
      />
      <text x={W - R - 6} y={bandTop + 16} textAnchor="end" fontSize={12} fill="#15803d">
        normal {last.range}
      </text>
      <path d={line} fill="none" stroke="#202020" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {s.map((x) => (
        <g key={x.date}>
          <circle cx={X(x.date)} cy={Y(x.f.num!)} r={7} fill="#fff" stroke={COLOR[x.f.status]} strokeWidth={3} />
          <text x={X(x.date)} y={Y(x.f.num!) - 14} textAnchor="middle" fontSize={14} fontWeight={600} fill={COLOR[x.f.status]}>
            {x.f.value}
          </text>
          <text x={X(x.date)} y={H - 16} textAnchor="middle" fontSize={12} fill="#71717a">
            {fmtDate(x.date)}
          </text>
        </g>
      ))}
    </svg>
  );
};

const TrendCallout = ({ s }: { s: Point[] }) => {
  const a = s[0]!, b = s[s.length - 1]!, f = b.f;
  const d = f.num! - a.f.num!;
  const pct = Math.abs((d / a.f.num!) * 100).toFixed(0);
  const dir = d < 0 ? "down" : d > 0 ? "up" : "unchanged";
  const state =
    f.status === "normal" ? "now within the normal range" : `still ${f.status} (normal ${f.range})`;
  return (
    <div className={cn("mt-4 rounded-xl bg-zinc-50 px-4 py-3.5 font-secondary text-[15px] leading-relaxed")}>
      <strong>{f.test}</strong> went {dir} from <strong>{a.f.value}</strong> to{" "}
      <strong>
        {f.value} {f.unit}
      </strong>{" "}
      ({pct}%) between {fmtDate(a.date)} and {fmtDate(b.date)}, and is {state}.
    </div>
  );
};

const PREFERRED = ["HbA1c", "LDL cholesterol"];

export const TimelineStep = ({
  uploads,
  sel,
  onOpen,
  onSample,
}: {
  uploads: string[];
  sel: string;
  onOpen: (uploadId: string) => void;
  onSample: () => void;
}) => {
  const [picked, setPicked] = useState<string | null>(null);
  const p = UPLOADS[sel]!.reports[0]!.patient;
  const reps = patientReports(uploads, p.name);

  const series: Record<string, Point[]> = {};
  for (const r of reps)
    for (const f of r.findings) (series[f.test] ??= []).push({ date: r.date, f });
  for (const [k, s] of Object.entries(series))
    if (s.length < 2 || s.some((x) => x.f.num == null)) delete series[k];
  const keys = Object.keys(series);
  const trend =
    picked && series[picked] ? picked : (PREFERRED.find((k) => series[k]) ?? keys[0] ?? null);

  return (
    <section>
      <PageHead
        eyebrow="Timeline"
        title={`${p.name}'s health over time`}
        right={<PatientLine p={p} />}
      />
      <div className={cn("grid gap-6 lg:grid-cols-[1fr_2fr]")}>
        <Card>
          <h3 className={cn("mb-4 font-semibold")}>
            {reps.length} report{reps.length === 1 ? "" : "s"}
          </h3>
          <ol>
            {[...reps].reverse().map((r, i, all) => {
              const abn = r.findings.filter((f) => f.status !== "normal").length;
              return (
                <li
                  key={`${r.upload}-${r.date}-${r.type}`}
                  className={cn(
                    "relative ml-1.5 cursor-pointer border-l-[1.5px] pb-5 pl-6",
                    i === all.length - 1 ? "border-transparent" : "border-zinc-200",
                  )}
                  onClick={() => onOpen(r.upload)}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 -left-[7px] h-3 w-3 rounded-full border-2 border-charcoal-900 bg-white",
                    )}
                  />
                  <div className={cn("font-semibold")}>{fmtDate(r.date)}</div>
                  <div className={cn("font-secondary text-sm text-zinc-500")}>
                    {REPORT_TYPE[r.type] ?? r.type}
                    {r.findings.length > 0 && (
                      <>
                        {" "}· {r.findings.length} tests ·{" "}
                        <span className={cn(abn > 0 && "text-[#F17463]")}>{abn} out of range</span>
                      </>
                    )}
                    {r.meds.length > 0 && <> · {r.meds.length} medicines</>}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
        <Card>
          <h3 className={cn("mb-4 font-semibold")}>Trend</h3>
          {trend ? (
            <>
              <div className={cn("mb-4 flex flex-wrap gap-2")}>
                {keys.map((k) => (
                  <Pill key={k} active={k === trend} onClick={() => setPicked(k)}>
                    {k}
                  </Pill>
                ))}
              </div>
              <TrendChart s={series[trend]!} />
              <TrendCallout s={series[trend]!} />
            </>
          ) : (
            <>
              <p className={cn("mb-4 font-secondary text-sm text-zinc-500")}>
                Upload two or more reports for {p.name} to see how values change over time.
              </p>
              <button className={cn(buttonLight, "px-4 py-2 text-sm")} onClick={onSample}>
                Add the 3-report sample
              </button>
            </>
          )}
        </Card>
      </div>
    </section>
  );
};
