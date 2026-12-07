"use client";

import { MarkAreaComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { type CSSProperties, useRef } from "react";
import { EChartsLineChart } from "@/components/evilcharts/charts/echarts-line-chart";
import { normalizeColor } from "@/components/evilcharts/ui/echarts-chart";
import { cn } from "@/lib/utils";

/*
 * One test's values over time with its normal range shaded: the chart every
 * screen uses (the Timeline's Trends, the landing preview, the demo). Built on
 * EvilCharts' ECharts line chart, with what it can't express on its own added
 * through its extendOption hook: dates on a time scale, the range as a dashed
 * band, and each marked value in its own shape (a triangle up above its range,
 * down below, a diamond either), so a mark never relies on colour alone.
 *
 * Colours come from the direction B tokens on the chart's own box, read on
 * every draw, so they follow the theme. A wrapper can set those tokens locally.
 */

// The shaded range is an ECharts markArea, which the line chart doesn't register.
echarts.use([MarkAreaComponent]);

export type Marker = "above" | "below" | "unknown";

export const MARKER_TOKEN: Record<Marker, string> = {
  above: "--danger",
  below: "--info",
  unknown: "--warning",
};

export type RangePoint = {
  time: number; // the Report's date, in ms
  value: number;
  marker?: Marker | null;
};

/** A marker path for each shape, centred on (x, y). */
export function markerPath(shape: Marker, x: number, y: number): string {
  const s = 7;
  switch (shape) {
    case "above":
      return `M${x},${y - s * 1.15} L${x + s},${y + s * 0.75} L${x - s},${y + s * 0.75} Z`;
    case "below":
      return `M${x},${y + s * 1.15} L${x + s},${y - s * 0.75} L${x - s},${y - s * 0.75} Z`;
    case "unknown":
      return `M${x},${y - s} L${x + s},${y} L${x},${y + s} L${x - s},${y} Z`;
  }
}

/** The legend's small copy of a marker shape. */
export function MarkerIcon({ shape, className }: { shape: Marker; className?: string }) {
  const fill = { above: "fill-danger", below: "fill-info", unknown: "fill-warning" }[shape];
  return (
    <svg
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="-7 -8 14 16"
      className={cn(fill, className)}
    >
      <path d={markerPath(shape, 0, 0)} />
    </svg>
  );
}

type Series = { type?: string; data?: unknown[] } & Record<string, unknown>;

export function RangeChart({
  name,
  points,
  range,
  y,
  xLabel,
  xTicks = "ends",
  valueLabels,
  className,
  style,
  animation = false,
}: {
  name: string; // the series' name, e.g. the test
  points: RangePoint[]; // oldest first
  range: { low: number | null; high: number | null } | null;
  y: { min: number; max: number; ticks?: number[] };
  xLabel: (time: number) => string;
  xTicks?: "ends" | "all"; // label the first and last dates, or every one
  valueLabels?: (index: number) => string; // a label above each point
  className?: string;
  style?: CSSProperties;
  animation?: boolean; // draw the line in from the left on first render
}) {
  const box = useRef<HTMLDivElement>(null);
  const times = points.map((p) => p.time);
  const t0 = times[0]!;
  const t1 = times.at(-1)!;
  // Room either side so the first and last markers aren't cut by the plot's edge.
  const pad = (t1 - t0) * 0.06 || 86_400_000;
  const tickTimes = xTicks === "all" ? times : [...new Set([t0, t1])];
  const interval =
    y.ticks && y.ticks.length > 1 ? y.ticks[1]! - y.ticks[0]! : undefined;

  const extendOption = (option: Record<string, unknown>) => {
    const read = (token: string) =>
      normalizeColor(
        getComputedStyle(box.current ?? document.documentElement).getPropertyValue(token),
      );
    const ink = read("--ink");
    const surface = read("--canvas");
    const series = (option.series as Series[]).map((sr, si) => {
      if (sr.type !== "line" || !Array.isArray(sr.data)) return sr;
      return {
        ...sr,
        showSymbol: true,
        symbol: "circle",
        symbolSize: 8,
        itemStyle: { color: ink, borderColor: surface, borderWidth: 1.5 },
        label: valueLabels
          ? {
              show: true,
              position: "top",
              distance: 9,
              color: ink,
              fontSize: 12,
              fontWeight: 600,
              formatter: (p: { dataIndex: number }) => valueLabels(p.dataIndex),
            }
          : undefined,
        data: points.map((p) => ({
          value: [p.time, p.value],
          ...(p.marker
            ? {
                symbol: `path://${markerPath(p.marker, 0, 0)}`,
                symbolSize: 13,
                symbolKeepAspect: true,
                itemStyle: {
                  color: read(MARKER_TOKEN[p.marker]),
                  borderColor: surface,
                  borderWidth: 1.5,
                },
              }
            : {}),
        })),
        ...(si === 0 && range
          ? {
              markArea: {
                silent: true,
                itemStyle: {
                  color: read("--success-bg"),
                  borderColor: read("--success"), // 3:1+ on its fill, so the edges read
                  borderWidth: 1,
                  borderType: [3, 3],
                },
                data: [[{ yAxis: range.low ?? y.min }, { yAxis: range.high ?? y.max }]],
              },
            }
          : {}),
      };
    });
    const xAxis = option.xAxis as Record<string, unknown>;
    const yAxis = option.yAxis as Record<string, unknown>;
    return {
      ...option,
      series,
      xAxis: {
        ...xAxis,
        type: "time",
        data: undefined,
        min: t0 - pad,
        max: t1 + pad,
        axisTick: { ...(xAxis.axisTick as object), customValues: tickTimes },
        axisLabel: {
          ...(xAxis.axisLabel as object),
          customValues: tickTimes,
          hideOverlap: true,
          formatter: (v: number) => xLabel(v),
        },
      },
      yAxis: { ...yAxis, min: y.min, max: y.max, interval },
    };
  };

  return (
    <div ref={box} style={style} className="w-full">
      <EChartsLineChart
        config={{ value: { label: name, colors: { light: ["var(--ink)"] } } }}
        data={points.map((p) => ({ time: p.time, value: p.value }))}
        xDataKey="time"
        animation={animation}
        className={cn("aspect-auto h-40 w-full", className)}
        extendOption={extendOption}
      >
        <EChartsLineChart.Grid />
        <EChartsLineChart.XAxis dataKey="time" hideDots />
        <EChartsLineChart.YAxis hideDots />
        <EChartsLineChart.Line dataKey="value" strokeWidth={1.75} />
      </EChartsLineChart>
    </div>
  );
}
