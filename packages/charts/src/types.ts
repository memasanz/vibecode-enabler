import type { CSSProperties } from "react";

import type { EChartsOption } from "./echarts.js";

export type DataValue = string | number | null;
export type TableRow = readonly DataValue[];

export interface AccessibleTableData {
  readonly caption: string;
  readonly columns: readonly string[];
  readonly rows: readonly TableRow[];
}

export interface ChartTemplate {
  readonly option: EChartsOption;
  readonly table: AccessibleTableData;
}

export interface ChartThemeTokens {
  readonly background?: string;
  readonly text?: string;
  readonly mutedText?: string;
  readonly axis?: string;
  readonly grid?: string;
  readonly palette?: readonly string[];
  readonly fontFamily?: string;
}

export interface DataBounds {
  readonly maxSeries?: number;
  readonly maxRows?: number;
  readonly maxValues?: number;
  readonly maxStringLength?: number;
}

export interface AccessibleEChartProps {
  readonly option: EChartsOption;
  readonly title: string;
  readonly description: string;
  readonly table: AccessibleTableData;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly height?: number | string;
  readonly loading?: boolean;
  readonly loadingLabel?: string;
  readonly empty?: boolean;
  readonly emptyLabel?: string;
  readonly error?: string | null;
  readonly showTable?: boolean;
  readonly theme?: ChartThemeTokens;
  readonly bounds?: DataBounds;
  readonly onChartReady?: (chart: import("echarts/core").ECharts) => void;
}

export interface DataFilter {
  readonly dimension: string;
  readonly operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in";
  readonly value: DataValue | readonly DataValue[];
}

export interface DataZoomConfig {
  readonly enabled?: boolean;
  readonly start?: number;
  readonly end?: number;
  readonly minSpan?: number;
  readonly maxSpan?: number;
}
