"use client";

import { MarkerIcon, RangeChart } from "@/components/record/range-chart";
import { formatReportDate, formatReportMonth, reportDateTime } from "@/lib/dates";
import { type Trend, type TrendPoint, yAxis } from "@/lib/trends";

/*
 * Trend charts on every record view: a small chart per Catalogue test found on
 * 2 or more Reports, with the latest Report's printed range shaded. A marked
 * value has its own shape (a triangle up above its range, down below, a diamond either), not just
 * another colour, and every value is also listed in words under its chart.
 */


/** Each marked value has its own shape and colour, and words in the list below. */
const SHAPES = {
  above: { key: "Above the range" },
  below: { key: "Below the range" },
  unknown: { key: "Marked value" },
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
    <section aria-labelledby="trends-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="trends-heading" className="text-heading text-ink">
          Trends
        </h2>
        <p className="text-body">
          Tests on 2 or more reports, oldest on the left. The shaded band is the
          normal range printed on your latest report.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
      className="flex h-full flex-col gap-4 rounded-tile border border-border bg-canvas p-6"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h3 id={headingId} className="text-body-lg font-semibold text-ink">
          {t.test}
        </h3>
        {t.unit ? <span className="text-label font-normal text-muted">{t.unit}</span> : null}
      </div>
      <div role="img" aria-label={describeTrend(t)}>
        <TrendChart trend={t} />
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal text-muted">
        {t.range ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block size-3 rounded-[3px] border border-success bg-success-bg"
            />
            {`Range on the latest report: ${t.rangeText}`}
          </span>
        ) : (
          <span>No range to shade</span>
        )}
        {shapes.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <MarkerIcon shape={s} />
            {SHAPES[s].key}
          </span>
        ))}
      </p>
      <ol className="flex flex-col gap-2 border-t border-border pt-4">
        {t.points.map((p) => {
          const shape = shapeOf(p);
          return (
            <li
              key={p.findingId}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5"
            >
              <time dateTime={p.date} className="min-w-28 text-label font-normal text-muted tabular-nums">
                {formatReportDate(p.date)}
              </time>{" "}
              <span
                className="font-semibold text-ink tabular-nums"
              >
                {withUnit(p.valueText, t.unit)}
              </span>{" "}
              {shape ? (
                <span className="inline-flex items-center gap-2 text-label font-normal text-body">
                  <MarkerIcon shape={shape} /> {flagText(p)}
                </span>
              ) : null}{" "}
              {p.corrected ? (
                <span className="text-label font-normal text-muted">Corrected by patient</span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </article>
  );
}

function TrendChart({ trend: t }: { trend: Trend }) {
  const y = yAxis(
    t.points.map((p) => p.value),
    t.range,
  );
  const first = t.points[0]!;
  const last = t.points.at(-1)!;
  // Months on the axis, unless the first and last share a month: then days.
  const sameMonth = formatReportMonth(first.date) === formatReportMonth(last.date);
  const label = sameMonth ? formatReportDate : formatReportMonth;
  const t0 = reportDateTime(first.date);
  return (
    <RangeChart
      name={t.test}
      points={t.points.map((p) => ({
        time: reportDateTime(p.date),
        value: p.value,
        marker: shapeOf(p),
      }))}
      range={t.range}
      y={{ min: y.domain[0], max: y.domain[1], ticks: y.ticks }}
      xLabel={(v) => label(v === t0 ? first.date : last.date)}
    />
  );
}
