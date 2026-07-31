# `@vibecode/charts`

Reusable, accessible React charts built with tree-shakable `echarts/core` imports. Builders are pure, return serializable options, and never emit executable formatter functions.

```tsx
import {
  AccessibleEChart,
  buildLineTrend,
  buildRevenueKpi,
} from "@vibecode/charts";

const trend = buildLineTrend({
  title: "Revenue trend",
  xLabel: "Month",
  yLabel: "USD",
  series: ["Revenue"],
  rows: [["Jan", 120_000], ["Feb", 138_000], ["Mar", 151_000]],
  dataZoom: { enabled: true, start: 20, end: 100 },
});

export function RevenueChart() {
  return (
    <AccessibleEChart
      title="Revenue trend"
      description="Monthly revenue increased from 120,000 to 151,000 US dollars."
      option={trend.option}
      table={trend.table}
      height={400}
      theme={{
        text: "#17202a",
        mutedText: "#566573",
        grid: "#d5d8dc",
        palette: ["#0067b8", "#8a2be2"],
      }}
    />
  );
}

const revenue = buildRevenueKpi(151_000, 145_000, "USD");
```

Also available: `buildRetentionKpi`, `buildSatisfactionKpi`, `buildSortedBarComparison`, `buildFunnel`, `buildHeatmap`, `buildScatterplot`, matching template components, and structured `applyDataFilters`.

Every chart requires a concise human-authored description and table data. `AccessibleEChart` enables ECharts ARIA and decals, mirrors data in an HTML table, resizes with `ResizeObserver`, and disposes its instance on unmount. Options are rejected if they contain functions, prototype-pollution keys, oversized strings, too many series, or excessive data.
