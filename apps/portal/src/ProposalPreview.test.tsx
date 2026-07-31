import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@vibecode/charts", () => ({
  AccessibleEChart: ({
    title,
    table,
  }: {
    readonly title: string;
    readonly table: { readonly columns: readonly string[]; readonly rows: readonly unknown[][] };
  }) => (
    <div>
      <h3>{title}</h3>
      <table>
        <thead><tr>{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{table.rows.map((row, index) => (
          <tr key={index}>{row.map((value, cell) => <td key={cell}>{String(value)}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  ),
}));

import { ProposalPreview } from "./ProposalPreview.js";

describe("proposal preview", () => {
  it("renders an accessible table from redacted profile samples", () => {
    render(
      <ProposalPreview
        title="Revenue over month"
        proposal={{
          id: "line-month-revenue",
          title: "Revenue over month",
          visualization: "line",
          confidence: 0.98,
          rationale: ["Month is temporal and revenue is numeric."],
          warnings: [],
          fields: { x: "month", y: "revenue" },
          echarts_options: { series: [{ type: "line" }] },
          accessibility: { summary: "Monthly revenue trend." },
          composer: {},
        }}
        profile={{
          shape: { rows: 1, columns: 2 },
          fields: [],
          sample_rows: [{ month: "2026-01-01", revenue: 120000 }],
          privacy_warnings: [],
          quality_findings: [],
        }}
      />,
    );

    expect(screen.getByRole("heading", { name: "Revenue over month" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("2026-01-01");
    expect(screen.getByRole("table")).toHaveTextContent("120000");
  });

  it("uses full-profile aggregates for KPI and histogram previews", () => {
    const profile = {
      shape: { rows: 3, columns: 1 },
      fields: [{
        name: "revenue",
        numeric_summary: {
          sum: 600,
          max: 300,
          histogram: [
            { lower: 100, upper: 200, count: 1 },
            { lower: 200, upper: 300, count: 2 },
          ],
        },
      }],
      sample_rows: [{ revenue: 100 }],
      privacy_warnings: [],
      quality_findings: [],
    };
    const common = {
      confidence: 0.9,
      rationale: ["Revenue is numeric."],
      warnings: [],
      fields: { value: "revenue" },
      accessibility: {},
      composer: {},
    };
    const { rerender } = render(
      <ProposalPreview
        title="Revenue"
        proposal={{
          ...common,
          id: "kpi-revenue",
          title: "Revenue",
          visualization: "kpi",
          echarts_options: { series: [{ type: "gauge" }] },
        }}
        profile={profile}
      />,
    );
    expect(screen.getByRole("table")).toHaveTextContent("600");
    expect(screen.getByRole("table")).not.toHaveTextContent("100");

    rerender(
      <ProposalPreview
        title="Revenue distribution"
        proposal={{
          ...common,
          id: "histogram-revenue",
          title: "Revenue distribution",
          visualization: "histogram",
          echarts_options: { series: [{ type: "bar" }] },
        }}
        profile={profile}
      />,
    );
    expect(screen.getByRole("table")).toHaveTextContent("100–200");
    expect(screen.getByRole("table")).toHaveTextContent("200–300");
  });

  it("derives a KPI aggregate from mean and non-null count for older profiles", () => {
    render(
      <ProposalPreview
        title="FTE Count"
        proposal={{
          id: "kpi-fte",
          title: "FTE Count",
          visualization: "kpi",
          confidence: 0.9,
          rationale: ["FTE Count is numeric."],
          warnings: [],
          fields: { value: "FTE Count" },
          echarts_options: { series: [{ type: "gauge" }] },
          accessibility: {},
          composer: {},
        }}
        profile={{
          shape: { rows: 4, columns: 1 },
          fields: [{
            name: "FTE Count",
            non_null_count: 4,
            numeric_summary: { mean: 42.5, max: 55 },
          }],
          sample_rows: [{ "FTE Count": 30 }],
          privacy_warnings: [],
          quality_findings: [],
        }}
      />,
    );

    expect(screen.getByRole("table")).toHaveTextContent("170");
  });
});
