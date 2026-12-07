"use client";

import { type CSSProperties, useState } from "react";
import { type Marker, RangeChart } from "@/components/record/range-chart";
import { yAxis } from "@/lib/trends";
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

const MARKER: Record<Status, Marker | null> = { high: "above", low: "below", normal: null };

// The demo's own palette, set on the chart's box so the shared chart picks it up.
const DEMO_TOKENS = {
  "--ink": "#202020",
  "--canvas": "#ffffff",
  "--danger": "#c2410c",
  "--info": "#2563eb",
  "--success": "#15803d",
  "--success-bg": "rgb(21 128 61 / 0.08)",
} as CSSProperties;

const TrendChart = ({ s }: { s: Point[] }) => {
  const last = s[s.length - 1]!.f;
  const range = last.lo != null || last.hi != null ? { low: last.lo, high: last.hi } : null;
  const y = yAxis(
    s.map((x) => x.f.num!),
    range,
  );
  const byTime = new Map(s.map((x) => [Date.parse(x.date), x.date]));
  return (
    <div role="img" aria-label={`Trend of ${last.test}`} className={cn("font-secondary")}>
      <RangeChart
        name={last.test}
        points={s.map((x) => ({
          time: Date.parse(x.date),
          value: x.f.num!,
          marker: MARKER[x.f.status],
        }))}
        range={range}
        y={{ min: y.domain[0], max: y.domain[1], ticks: y.ticks }}
        xLabel={(v) => fmtDate(byTime.get(v) ?? "")}
        xTicks="all"
        valueLabels={(i) => s[i]!.f.value}
        className="h-72"
        style={DEMO_TOKENS}
      />
      {range ? (
        <p className={cn("mt-2 text-right text-[13px] text-[#15803d]")}>Shaded: normal {last.range}</p>
      ) : null}
    </div>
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
                      "absolute top-0.5 -left-[7px] h-3 w-3 rounded-full border-2 border-[#202020] bg-white",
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
