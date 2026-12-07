"use client";

import { ReferenceArea } from "recharts";
import { EvilLineChart } from "@/components/evilcharts/charts/recharts-line-chart";
import { formatReportDate, formatReportMonth, reportDateTime } from "@/lib/dates";
import { type Trend, type TrendPoint, yAxis } from "@/lib/trends";

/*
 * Trend charts on every record view: a small chart per Catalogue test found on
 * 2 or more Reports, with the latest Report's printed range shaded. A marked
 * value has its own shape (▲ above its range, ▼ below, ◆ either), not just
 * another colour, and every value is also listed in words under its chart.
 */

// Direction D tokens (app/globals.css).
const INK = "var(--color-ink)";
const MARKED = "var(--color-accent-strong)"; // 5.5:1 on white
const SURFACE = "var(--color-surface)";
const RANGE_FILL = "var(--color-ok-tint)";
const RANGE_EDGE = "var(--color-ok)"; // 5:1 on white, so the range's edges read

const SHAPES = {
  above: { mark: "▲", key: "Above the range" },
  below: { mark: "▼", key: "Below the range" },
  unknown: { mark: "◆", key: "Marked value" },
} as const;

type Shape = keyof typeof SHAPES;

function shapeOf(p: TrendPoint): Shape | null {
  if (!p.flag) return null;
  return p.direction ?? "unknown";
}

/** A marked value in words: why, and which side of its range. */
function flagText(p: TrendPoint): string {
  return p.direction ? `${p.flag}, ${p.direction} the range` : (p.flag ?? "");
}

export function Trends({ trends }: { trends: Trend[] }) {
  if (trends.length === 0) return null;
  return (
    <section aria-labelledby="trends-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 id="trends-heading" className="text-lg font-semibold text-ink">
          Trends
        </h2>
        <p className="text-sm text-ink-body">
          Tests on 2 or more reports, oldest on the left.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {trends.map((t) => (
          <li key={t.test}>
            <TrendCard trend={t} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function withUnit(value: string, unit: string | null): string {
  return unit ? `${value} ${unit}` : value;
}

/** The chart in words, for screen readers. */
export function describeTrend(t: Trend): string {
  const first = t.points[0]!;
  const last = t.points.at(-1)!;
  const above = t.points.filter((p) => p.flag && p.direction === "above").length;
  const below = t.points.filter((p) => p.flag && p.direction === "below").length;
  const marked = t.points.filter((p) => p.flag).length;
  const sides = [
    above ? `${above} above` : "",
    below ? `${below} below` : "",
  ].filter(Boolean);
  return [
    `${t.test}${t.unit ? ` in ${t.unit}` : ""}, ${t.points.length} values from ${formatReportDate(first.date)} to ${formatReportDate(last.date)}: ${t.points.map((p) => p.valueText).join(", ")}.`,
    marked > 0
      ? ` ${marked} ${marked === 1 ? "is" : "are"} marked${sides.length ? ` (${sides.join(", ")} the range)` : ""}.`
      : "",
    t.range
      ? ` Shaded: the range printed on the latest report, ${t.rangeText}.`
      : " No range is shaded.",
  ].join("");
}

function TrendCard({ trend: t }: { trend: Trend }) {
  const headingId = `trend-${t.test.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  const shapes = (Object.keys(SHAPES) as Shape[]).filter((s) =>
    t.points.some((p) => shapeOf(p) === s),
  );
  return (
    <article
      aria-labelledby={headingId}
      className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4"
    >
      <h3 id={headingId} className="text-base font-semibold text-ink">
        {t.test}
      </h3>
      <div role="img" aria-label={describeTrend(t)}>
        <TrendChart trend={t} />
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-body">
        {t.range ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block size-3 rounded-sm border border-ok bg-ok-tint"
            />
            {`Range on the latest report: ${t.rangeText}`}
          </span>
        ) : (
          <span>No range to shade</span>
        )}
        {shapes.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="text-accent-strong">
              {SHAPES[s].mark}
            </span>
            {SHAPES[s].key}
          </span>
        ))}
      </p>
      <ol className="flex flex-col gap-1 border-t border-line pt-2 text-sm">
        {t.points.map((p) => {
          const shape = shapeOf(p);
          return (
            <li
              key={p.findingId}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5"
            >
              <time dateTime={p.date} className="text-ink-body tabular-nums">
                {formatReportDate(p.date)}
              </time>{" "}
              <span
                className={`font-semibold tabular-nums ${shape ? "text-accent-strong" : "text-ink"}`}
              >
                {withUnit(p.valueText, t.unit)}
              </span>{" "}
              {shape ? (
                <span className="inline-flex items-center gap-1 text-accent-strong">
                  <span aria-hidden="true">{SHAPES[shape].mark}</span>{" "}
                  {flagText(p)}
                </span>
              ) : null}{" "}
              {p.corrected ? (
                <span className="text-ink-body">Corrected by patient</span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </article>
  );
}

/** One plotted value: its Report date as a time, for a time-scaled x-axis. */
type ChartPoint = { time: number; value: number; shape: Shape | null };

/** A marker path for each shape, centred on (x, y). */
function markerPath(shape: Shape, x: number, y: number): string {
  const s = 6;
  switch (shape) {
    case "above":
      return `M${x},${y - s * 1.15} L${x + s},${y + s * 0.75} L${x - s},${y + s * 0.75} Z`;
    case "below":
      return `M${x},${y + s * 1.15} L${x + s},${y - s * 0.75} L${x - s},${y - s * 0.75} Z`;
    case "unknown":
      return `M${x},${y - s} L${x + s},${y} L${x},${y + s} L${x - s},${y} Z`;
  }
}

function Marker(props: {
  cx?: number;
  cy?: number;
  payload?: ChartPoint;
  index?: number;
}) {
  const { cx, cy, payload, index } = props;
  if (cx === undefined || cy === undefined || !payload) return <g key={index} />;
  if (payload.shape) {
    return (
      <path
        key={index}
        d={markerPath(payload.shape, cx, cy)}
        fill={MARKED}
        stroke={SURFACE}
        strokeWidth={1.5}
      />
    );
  }
  return (
    <circle
      key={index}
      cx={cx}
      cy={cy}
      r={3.5}
      fill={INK}
      stroke={SURFACE}
      strokeWidth={1.5}
    />
  );
}

function TrendChart({ trend: t }: { trend: Trend }) {
  const data: ChartPoint[] = t.points.map((p) => ({
    time: reportDateTime(p.date),
    value: p.value,
    shape: shapeOf(p),
  }));
  const y = yAxis(
    t.points.map((p) => p.value),
    t.range,
  );
  const [yMin, yMax] = y.domain;
  const first = t.points[0]!;
  const last = t.points.at(-1)!;
  // Months on the axis, unless the first and last share a month: then days.
  const sameMonth = formatReportMonth(first.date) === formatReportMonth(last.date);
  const label = sameMonth ? formatReportDate : formatReportMonth;
  const ticks = [...new Set([data[0]!.time, data.at(-1)!.time])];
  return (
    <EvilLineChart
      config={{ value: { label: t.test, colors: { light: [INK] } } }}
      data={data}
      animationType="none"
      className="aspect-auto h-36"
      // The chart is one image with a description; its points aren't separate stops.
      chartProps={{
        accessibilityLayer: false,
        margin: { top: 8, right: 12, bottom: 0, left: 0 },
      }}
    >
      {t.range ? (
        <ReferenceArea
          y1={t.range.low ?? yMin}
          y2={t.range.high ?? yMax}
          fill={RANGE_FILL}
          fillOpacity={1}
          stroke={RANGE_EDGE}
          strokeDasharray="3 3"
          ifOverflow="hidden"
        />
      ) : null}
      <EvilLineChart.XAxis
        dataKey="time"
        type="number"
        scale="time"
        domain={[ticks[0]!, ticks.at(-1)!]}
        ticks={ticks}
        tickFormatter={(v: number) =>
          label(v === data[0]!.time ? first.date : last.date)
        }
        padding={{ left: 14, right: 14 }}
      />
      <EvilLineChart.YAxis domain={y.domain} ticks={y.ticks} interval={0} />
      <EvilLineChart.Line
        dataKey="value"
        strokeWidth={1.75}
        lineProps={{ dataKey: "value", dot: Marker, activeDot: false }}
      />
    </EvilLineChart>
  );
}
