import { AccessibleEChart, type EChartsOption } from "@vibecode/charts";

import type {
  DatasetProfile,
  VisualizationProposal,
} from "./lib/data-agent-client.js";

export interface ProposalPreviewProps {
  readonly proposal: VisualizationProposal;
  readonly title: string;
  readonly profile: DatasetProfile;
}

export function ProposalPreview({ proposal, title, profile }: ProposalPreviewProps) {
  const columns = [...new Set(
    Object.values(proposal.fields).filter((value): value is string => typeof value === "string"),
  )];
  const rows = profile.sample_rows.map((row) => columns.map((column) => {
    const value = row[column];
    return typeof value === "string" || typeof value === "number" || value === null
      ? value
      : value === undefined ? null : String(value);
  }));
  let previewColumns = columns;
  let previewRows = rows;
  let previewBasis = "Sample preview.";
  let option: EChartsOption = {
    ...proposal.echarts_options,
    dataset: {
      source: [
        previewColumns,
        ...previewRows,
      ],
    },
  } as EChartsOption;

  if (proposal.visualization === "kpi") {
    const metric = columns.at(-1);
    const summary = metric ? findNumericSummary(profile, metric) : undefined;
    if (metric && summary?.sum !== undefined) {
      const value = summary.sum;
      previewBasis = "Full profiled dataset preview.";
      previewColumns = ["Metric", "Aggregate value"];
      previewRows = [[metric, value]];
      option = {
        ...option,
        series: [{
          type: "gauge",
          min: Math.min(0, value),
          max: Math.max(summary.max ?? value, value, 1) * 1.1,
          pointer: { show: false },
          progress: { show: true, width: 14 },
          axisLine: { lineStyle: { width: 14 } },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          title: { offsetCenter: [0, "58%"] },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, "5%"],
            fontSize: 34,
          },
          data: [{ value, name: metric }],
        }],
      };
    } else {
      previewColumns = [];
      previewRows = [];
    }
  } else if (proposal.visualization === "histogram") {
    const metric = columns.at(-1);
    const bins = metric ? findNumericSummary(profile, metric)?.histogram : undefined;
    if (bins && bins.length > 0) {
      previewBasis = "Full profiled dataset preview.";
      previewColumns = ["bin_label", "count"];
      previewRows = bins.map((bin) => [
        `${bin.lower.toLocaleString()}–${bin.upper.toLocaleString()}`,
        bin.count,
      ]);
      option = {
        ...option,
        dataset: { source: [previewColumns, ...previewRows] },
      };
    }
  }

  return (
    <section
      className="proposal-preview"
      aria-label="Live visualization preview"
      data-render-signature={describeRender(title, option, previewRows.length)}
    >
      <span className="eyebrow">Live preview</span>
      <AccessibleEChart
        title={title}
        description={`${previewBasis} ${proposal.accessibility.summary ?? proposal.rationale[0] ?? title}`}
        option={option}
        table={{
          caption: `Accessible data for ${title}`,
          columns: previewColumns,
          rows: previewRows,
        }}
        empty={previewRows.length === 0 || previewColumns.length === 0}
        emptyLabel="No preview rows are available."
        height={280}
      />
    </section>
  );
}

/**
 * Describes what this chart actually renders so the embedded preview can prove a
 * visible change occurred. Covers the attributes an agent edit can alter without
 * changing any visible text: series type, series colour, and plotted row count.
 */
function describeRender(
  title: string,
  option: EChartsOption,
  rowCount: number,
): string {
  const raw = (option as { series?: unknown }).series;
  const series = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  const shapes = series.map((item) => {
    const entry = item as {
      type?: unknown;
      color?: unknown;
      itemStyle?: { color?: unknown } | undefined;
      lineStyle?: { color?: unknown } | undefined;
    };
    const colour = [entry.itemStyle?.color, entry.lineStyle?.color, entry.color]
      .find((value): value is string => typeof value === "string") ?? "";
    return `${typeof entry.type === "string" ? entry.type : "?"}:${colour}`;
  });
  return `${title}|${shapes.join(",")}|${rowCount}`;
}

interface NumericSummary {
  readonly sum?: number;
  readonly max?: number;
  readonly histogram?: readonly {
    readonly lower: number;
    readonly upper: number;
    readonly count: number;
  }[];
}

function findNumericSummary(
  profile: DatasetProfile,
  fieldName: string,
): NumericSummary | undefined {
  const field = profile.fields.find((candidate) => candidate.name === fieldName);
  const value = field?.numeric_summary;
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const summary = value as Readonly<Record<string, unknown>>;
  const nonNullCount = typeof field?.non_null_count === "number"
    ? field.non_null_count
    : undefined;
  const sum = typeof summary.sum === "number"
    ? summary.sum
    : typeof summary.mean === "number" && nonNullCount !== undefined
      ? summary.mean * nonNullCount
      : undefined;
  const histogram = Array.isArray(summary.histogram)
    ? summary.histogram.flatMap((item) => {
        if (item === null || typeof item !== "object" || Array.isArray(item)) return [];
        const bin = item as Readonly<Record<string, unknown>>;
        return typeof bin.lower === "number"
          && typeof bin.upper === "number"
          && typeof bin.count === "number"
          ? [{ lower: bin.lower, upper: bin.upper, count: bin.count }]
          : [];
      })
    : undefined;
  return {
    ...(sum !== undefined && { sum }),
    ...(typeof summary.max === "number" && { max: summary.max }),
    ...(histogram && { histogram }),
  };
}
