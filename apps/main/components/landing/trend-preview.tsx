"use client";

import { MarkerIcon, RangeChart } from "@/components/record/range-chart";

/*
 * Fasting glucose over five reports: an example of the Timeline's trend chart,
 * drawn with the same component, with the normal range shaded and values above
 * it drawn as triangles.
 */
const POINTS = [
  { label: "Feb 2024", time: Date.UTC(2024, 1, 10), value: 98 },
  { label: "Aug 2024", time: Date.UTC(2024, 7, 10), value: 112 },
  { label: "Feb 2025", time: Date.UTC(2025, 1, 10), value: 126 },
  { label: "Aug 2025", time: Date.UTC(2025, 7, 10), value: 108 },
  { label: "Feb 2026", time: Date.UTC(2026, 1, 10), value: 96 },
];
const RANGE = { low: 70, high: 100 };

export function TrendPreview() {
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="flex items-baseline justify-between gap-4">
        <span className="text-base font-semibold text-ink">Fasting glucose</span>
        <span className="text-label font-normal text-muted">mg/dL</span>
      </figcaption>
      <div
        role="img"
        aria-label="Example trend: fasting glucose 98, 112, 126, 108 and 96 mg/dL from February 2024 to February 2026. Three values are above the normal range of 70 to 100."
      >
        <RangeChart
          name="Fasting glucose"
          points={POINTS.map((p) => ({
            time: p.time,
            value: p.value,
            marker: p.value > RANGE.high ? "above" : null,
          }))}
          range={RANGE}
          y={{ min: 60, max: 135, ticks: [60, 85, 110, 135] }}
          xLabel={(v) => POINTS.find((p) => p.time === v)?.label ?? ""}
          className="h-44"
        />
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal text-muted">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-[3px] border border-success bg-success-bg" />
          Normal 70–100
        </span>
        <span className="inline-flex items-center gap-2">
          <MarkerIcon shape="above" />
          Above range
        </span>
      </p>
    </figure>
  );
}
