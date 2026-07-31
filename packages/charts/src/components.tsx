import { AccessibleEChart } from "./AccessibleEChart.js";
import type { AccessibleEChartProps, ChartTemplate } from "./types.js";

export type TemplateChartProps = Omit<AccessibleEChartProps, "option" | "table"> & {
  readonly template: ChartTemplate;
};

export function TemplateChart({ template, ...props }: TemplateChartProps) {
  return <AccessibleEChart {...props} option={template.option} table={template.table} />;
}

export const KpiCardChart = TemplateChart;
export const LineTrendChart = TemplateChart;
export const SortedBarComparisonChart = TemplateChart;
export const FunnelChart = TemplateChart;
export const HeatmapChart = TemplateChart;
export const ScatterplotChart = TemplateChart;
