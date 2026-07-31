import type { AccessibleTableData, EChartsOption } from "@vibecode/charts";

export type DataScalar = string | number | boolean | null;

export interface GridPosition {
  readonly column: number;
  readonly row: number;
  readonly columnSpan: number;
  readonly rowSpan: number;
}

export interface DataBinding {
  readonly queryId: string;
  readonly filters?: Readonly<Record<string, DataScalar | readonly DataScalar[]>>;
}

interface BaseComponent {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly position: GridPosition;
  readonly binding?: DataBinding;
}

export interface ChartComponent extends BaseComponent {
  readonly kind: "chart";
  readonly option: EChartsOption;
  readonly table: AccessibleTableData;
}

export interface KpiComponent extends BaseComponent {
  readonly kind: "kpi";
  readonly value: string;
  readonly comparison?: string;
}

export interface TableComponent extends BaseComponent {
  readonly kind: "table";
  readonly table: AccessibleTableData;
}

export interface TextComponent extends BaseComponent {
  readonly kind: "text";
  readonly body: string;
}

export type DashboardComponent =
  | ChartComponent
  | KpiComponent
  | TableComponent
  | TextComponent;

export interface DashboardFilter {
  readonly id: string;
  readonly label: string;
  readonly field: string;
  readonly kind: "select" | "dateRange" | "search";
}

export interface DashboardTheme {
  readonly name: string;
  readonly primary: string;
  readonly accent: string;
  readonly background: string;
  readonly surface: string;
  readonly text: string;
  readonly muted: string;
  readonly border: string;
  readonly fontFamily: "sans" | "serif" | "humanistSans";
  readonly headingWeight: 400 | 500 | 600 | 700;
  readonly cornerStyle: "square" | "rounded" | "pill";
  readonly navigationStyle: "surface" | "brand";
  readonly heroStyle: "surface" | "brand";
  readonly density: "compact" | "comfortable" | "spacious";
}

export interface DashboardSpec {
  readonly schemaVersion: "1.0";
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly theme?: DashboardTheme;
  readonly columns: number;
  readonly filters?: readonly DashboardFilter[];
  readonly components: readonly DashboardComponent[];
}

export interface GeneratedFile {
  readonly path: string;
  readonly content: string;
}
