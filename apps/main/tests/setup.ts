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

// torph animates with Web Animations and matchMedia, which jsdom lacks. Tests
// read the words, so morphing text renders as plain text.
vi.mock("torph/react", async () => {
  const { createElement } = await import("react");
  return {
    TextMorph: ({ children, className }: { children: unknown; className?: string }) =>
      createElement("span", { className }, children as string),
  };
});
