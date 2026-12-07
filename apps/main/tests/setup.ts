import { vi } from "vitest";

// jsdom has no canvas for ECharts to draw on. Tests read the charts'
// descriptions and value lists, so every chart's drawing is stubbed.
vi.mock("@/components/evilcharts/charts/echarts-line-chart", () => {
  const EChartsLineChart = Object.assign(() => null, {
    Grid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Line: () => null,
  });
  return { EChartsLineChart };
});
