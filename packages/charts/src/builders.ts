import type {
  InsideDataZoomComponentOption,
  SliderDataZoomComponentOption,
  XAxisComponentOption,
  YAxisComponentOption,
} from "echarts";
import type { BarSeriesOption, LineSeriesOption } from "echarts/charts";

import type { EChartsOption } from "./echarts.js";
import type {
  ChartTemplate,
  DataFilter,
  DataValue,
  DataZoomConfig,
  TableRow,
} from "./types.js";

type DataRecord = Readonly<Record<string, DataValue>>;

function orderedComparison(
  actual: DataValue | undefined,
  expected: DataValue | readonly DataValue[],
  compare: (result: number) => boolean,
): boolean {
  if (actual === undefined || actual === null || Array.isArray(expected) || expected === null) {
    return false;
  }
  if (typeof actual !== typeof expected) return false;
  if (typeof actual === "number" && typeof expected === "number") {
    return compare(actual - expected);
  }
  if (typeof actual === "string" && typeof expected === "string") {
    return compare(actual.localeCompare(expected));
  }
  return false;
}

function percent(value: number): string {
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)}%`;
}

function currency(value: number, currencyCode: string): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(value);
}

function dataZoom(config: DataZoomConfig | undefined): EChartsOption["dataZoom"] {
  if (!config?.enabled) return undefined;
  const range = {
    start: config.start ?? 0,
    end: config.end ?? 100,
    ...(config.minSpan === undefined ? {} : { minSpan: config.minSpan }),
    ...(config.maxSpan === undefined ? {} : { maxSpan: config.maxSpan }),
  };
  const inside: InsideDataZoomComponentOption = {
    type: "inside",
    ...range,
    filterMode: "filter",
  };
  const slider: SliderDataZoomComponentOption = {
    type: "slider",
    ...range,
    filterMode: "filter",
  };
  return [inside, slider];
}

export function applyDataFilters<T extends DataRecord>(
  rows: readonly T[],
  filters: readonly DataFilter[],
): T[] {
  return rows.filter((row) => filters.every((filter) => {
    const actual = row[filter.dimension];
    const expected = filter.value;
    switch (filter.operator) {
      case "eq": return actual === expected;
      case "neq": return actual !== expected;
      case "gt": return orderedComparison(actual, expected, (result) => result > 0);
      case "gte": return orderedComparison(actual, expected, (result) => result >= 0);
      case "lt": return orderedComparison(actual, expected, (result) => result < 0);
      case "lte": return orderedComparison(actual, expected, (result) => result <= 0);
      case "in": return Array.isArray(expected) && expected.includes(actual);
    }
  }));
}

export interface KpiCardInput {
  readonly title: string;
  readonly value: number;
  readonly target?: number;
  readonly unit: "currency" | "percent" | "score";
  readonly currency?: string;
  readonly description?: string;
}

export function buildKpiCard(input: KpiCardInput): ChartTemplate {
  const maximum = input.unit === "percent" ? 100 : Math.max(input.target ?? input.value, input.value) * 1.15 || 1;
  const displayValue = input.unit === "currency"
    ? currency(input.value, input.currency ?? "USD")
    : input.unit === "percent" ? percent(input.value) : input.value.toLocaleString();
  const targetText = input.target === undefined ? "" : ` Target: ${
    input.unit === "currency"
      ? currency(input.target, input.currency ?? "USD")
      : input.unit === "percent" ? percent(input.target) : input.target.toLocaleString()
  }.`;

  return {
    option: {
      animationDuration: 300,
      title: { text: input.title, subtext: `${displayValue}.${targetText}`, left: "center" },
      tooltip: { show: false },
      series: [{
        type: "gauge",
        min: 0,
        max: maximum,
        progress: { show: true, width: 14 },
        axisLine: { lineStyle: { width: 14 } },
        pointer: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        detail: { show: false },
        data: [{ value: input.value, name: input.title }],
      }],
    },
    table: {
      caption: input.description ?? `${input.title}: ${displayValue}.${targetText}`,
      columns: ["Metric", "Value", "Target"],
      rows: [[input.title, displayValue, input.target ?? null]],
    },
  };
}

export const buildRevenueKpi = (
  value: number,
  target?: number,
  currencyCode = "USD",
): ChartTemplate => buildKpiCard({
  title: "Revenue",
  value,
  unit: "currency",
  currency: currencyCode,
  ...(target === undefined ? {} : { target }),
});

export const buildRetentionKpi = (value: number, target?: number): ChartTemplate =>
  buildKpiCard({
    title: "Retention",
    value,
    unit: "percent",
    ...(target === undefined ? {} : { target }),
  });

export const buildSatisfactionKpi = (value: number, target?: number): ChartTemplate =>
  buildKpiCard({
    title: "Satisfaction",
    value,
    unit: "score",
    ...(target === undefined ? {} : { target }),
  });

export interface LineTrendInput {
  readonly title: string;
  readonly xLabel?: string;
  readonly yLabel?: string;
  readonly rows: readonly (readonly [string, ...number[]])[];
  readonly series: readonly string[];
  readonly smooth?: boolean;
  readonly area?: boolean;
  readonly dataZoom?: DataZoomConfig;
}

export function buildLineTrend(input: LineTrendInput): ChartTemplate {
  const source: Array<Array<string | number>> = [
    ["Category", ...input.series],
    ...input.rows.map((row) => [...row]),
  ];
  const large = input.rows.length > 2_000;
  const zoom = dataZoom(input.dataZoom);
  const xAxis: XAxisComponentOption = {
    type: "category",
    ...(input.xLabel === undefined ? {} : { name: input.xLabel }),
  };
  const yAxis: YAxisComponentOption = {
    type: "value",
    scale: true,
    ...(input.yLabel === undefined ? {} : { name: input.yLabel }),
  };
  const series: LineSeriesOption[] = input.series.map((name) => ({
    type: "line",
    name,
    encode: { x: "Category", y: name },
    smooth: input.smooth ?? false,
    showSymbol: input.rows.length <= 100,
    sampling: "minmax",
    ...(input.area ? { areaStyle: {} } : {}),
    emphasis: { focus: "series" },
  }));
  return {
    option: {
      animation: !large,
      title: { text: input.title },
      aria: { enabled: true, decal: { show: true } },
      dataset: { source },
      tooltip: { trigger: "axis" },
      legend: {},
      grid: { containLabel: true, left: 24, right: 24, bottom: input.dataZoom?.enabled ? 72 : 24 },
      xAxis,
      yAxis,
      ...(zoom === undefined ? {} : { dataZoom: zoom }),
      series,
    },
    table: { caption: input.title, columns: ["Category", ...input.series], rows: input.rows },
  };
}

export interface BarComparisonInput {
  readonly title: string;
  readonly rows: readonly (readonly [string, ...number[]])[];
  readonly series: readonly string[];
  readonly direction?: "ascending" | "descending";
  readonly stacked?: boolean;
}

function segmentTotal(row: readonly [string, ...number[]]): number {
  const [, ...values] = row;
  return values.reduce((sum, value) => sum + value, 0);
}

export function buildSortedBarComparison(input: BarComparisonInput): ChartTemplate {
  const multiplier = input.direction === "ascending" ? 1 : -1;
  const rows = [...input.rows].sort((a, b) =>
    multiplier * (segmentTotal(a) - segmentTotal(b)));
  const source: Array<Array<string | number>> = [
    ["Segment", ...input.series],
    ...rows.map((row) => [...row]),
  ];
  const series: BarSeriesOption[] = input.series.map((name) => ({
    type: "bar",
    name,
    encode: { x: name, y: "Segment" },
    ...(input.stacked ? { stack: "total" } : {}),
    label: { show: rows.length <= 20, position: "right" },
    emphasis: { focus: "series" },
    large: rows.length > 400,
    largeThreshold: 400,
  }));
  return {
    option: {
      animationDuration: 300,
      title: { text: input.title },
      aria: { enabled: true, decal: { show: true } },
      dataset: { source },
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: {},
      grid: { containLabel: true },
      xAxis: { type: "value" },
      yAxis: { type: "category" },
      series,
    },
    table: { caption: input.title, columns: ["Segment", ...input.series], rows },
  };
}

export interface FunnelInput {
  readonly title: string;
  readonly rows: readonly (readonly [string, number])[];
}

export function buildFunnel(input: FunnelInput): ChartTemplate {
  const rows = [...input.rows].sort((a, b) => b[1] - a[1]);
  return {
    option: {
      animationDuration: 300,
      title: { text: input.title },
      aria: { enabled: true, decal: { show: true } },
      tooltip: { trigger: "item" },
      series: [{
        type: "funnel",
        name: input.title,
        sort: "descending",
        gap: 2,
        label: { show: true, position: "inside" },
        emphasis: { label: { fontSize: 16 } },
        data: rows.map(([name, value]) => ({ name, value })),
      }],
    },
    table: { caption: input.title, columns: ["Stage", "Value"], rows },
  };
}

export interface HeatmapInput {
  readonly title: string;
  readonly xCategories: readonly string[];
  readonly yCategories: readonly string[];
  readonly values: readonly (readonly [number, number, number])[];
  readonly min?: number;
  readonly max?: number;
}

export function buildHeatmap(input: HeatmapInput): ChartTemplate {
  const values = input.values.map(([x, y, value]) => [x, y, value] as [number, number, number]);
  const all = values.map((entry) => entry[2]);
  const rows: TableRow[] = values.map(([x, y, value]) => [
    input.yCategories[y] ?? y,
    input.xCategories[x] ?? x,
    value,
  ]);
  return {
    option: {
      animation: values.length < 2_000,
      title: { text: input.title },
      aria: { enabled: true, decal: { show: true } },
      tooltip: { position: "top" },
      grid: { containLabel: true },
      xAxis: { type: "category", data: [...input.xCategories], splitArea: { show: true } },
      yAxis: { type: "category", data: [...input.yCategories], splitArea: { show: true } },
      visualMap: {
        min: input.min ?? Math.min(...all, 0),
        max: input.max ?? Math.max(...all, 1),
        calculable: true,
        orient: "horizontal",
        left: "center",
        bottom: 0,
      },
      series: [{
        type: "heatmap",
        name: input.title,
        data: values,
        label: { show: values.length <= 100 },
        progressive: 1_000,
        emphasis: { itemStyle: { shadowBlur: 8 } },
      }],
    },
    table: { caption: input.title, columns: ["Row", "Column", "Value"], rows },
  };
}

export interface ScatterplotInput {
  readonly title: string;
  readonly xLabel: string;
  readonly yLabel: string;
  readonly rows: readonly (readonly [number, number, string?])[];
  readonly dataZoom?: DataZoomConfig;
}

export function buildScatterplot(input: ScatterplotInput): ChartTemplate {
  const large = input.rows.length > 2_000;
  const source: Array<Array<string | number | null>> = input.rows.map(
    ([x, y, label]) => [x, y, label ?? null],
  );
  const zoom = dataZoom(input.dataZoom);
  return {
    option: {
      animation: !large,
      title: { text: input.title },
      aria: { enabled: true, decal: { show: true } },
      dataset: {
        dimensions: [input.xLabel, input.yLabel, "Label"],
        source,
      },
      tooltip: { trigger: "item" },
      grid: { containLabel: true, bottom: input.dataZoom?.enabled ? 72 : 24 },
      xAxis: { type: "value", name: input.xLabel, scale: true },
      yAxis: { type: "value", name: input.yLabel, scale: true },
      ...(zoom === undefined ? {} : { dataZoom: zoom }),
      series: [{
        type: "scatter",
        name: input.title,
        encode: { x: input.xLabel, y: input.yLabel, itemName: "Label" },
        large,
        largeThreshold: 2_000,
        progressive: 4_000,
        progressiveThreshold: 8_000,
        emphasis: { focus: "self" },
      }],
    },
    table: {
      caption: input.title,
      columns: [input.xLabel, input.yLabel, "Label"],
      rows: input.rows.map(([x, y, label]) => [x, y, label ?? null]),
    },
  };
}
