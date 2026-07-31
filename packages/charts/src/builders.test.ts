// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  applyDataFilters,
  buildFunnel,
  buildHeatmap,
  buildLineTrend,
  buildRetentionKpi,
  buildRevenueKpi,
  buildSatisfactionKpi,
  buildScatterplot,
  buildSortedBarComparison,
} from "./builders.js";
import { assertSafeStructuredValue } from "./safety.js";

describe("chart builders", () => {
  it("builds a serializable KPI template", () => {
    const template = buildRevenueKpi(125_000, 100_000);
    expect(template.table.rows[0]?.[0]).toBe("Revenue");
    expect(() => assertSafeStructuredValue(template.option)).not.toThrow();
    expect(JSON.stringify(template.option)).not.toContain("function");
  });

  it("builds dataset-driven line options with data zoom", () => {
    const template = buildLineTrend({
      title: "Monthly revenue",
      rows: [["Jan", 10], ["Feb", 20]],
      series: ["Revenue"],
      dataZoom: { enabled: true, start: 25 },
    });
    expect(template.option.dataset).toBeDefined();
    expect(template.option.dataZoom).toHaveLength(2);
  });

  it("sorts segment bars descending by total", () => {
    const template = buildSortedBarComparison({
      title: "Segments",
      series: ["Current", "Prior"],
      rows: [["Small", 1, 1], ["Enterprise", 10, 10]],
    });
    expect(template.table.rows[0]?.[0]).toBe("Enterprise");
  });

  it("applies structured filters without embedding callbacks", () => {
    const rows = [{ segment: "A", value: 3 }, { segment: "B", value: 8 }];
    expect(applyDataFilters(rows, [{ dimension: "value", operator: "gte", value: 5 }]))
      .toEqual([{ segment: "B", value: 8 }]);
  });

  it("keeps every exported template structured and table-backed", () => {
    const templates = [
      buildRevenueKpi(125_000, 100_000),
      buildRetentionKpi(92, 90),
      buildSatisfactionKpi(4.7, 4.5),
      buildLineTrend({
        title: "Trend",
        rows: [["Jan", 1], ["Feb", 2]],
        series: ["Value"],
      }),
      buildSortedBarComparison({
        title: "Comparison",
        rows: [["A", 1], ["B", 2]],
        series: ["Value"],
      }),
      buildFunnel({ title: "Pipeline", rows: [["Lead", 100], ["Won", 20]] }),
      buildHeatmap({
        title: "Activity",
        xCategories: ["Mon"],
        yCategories: ["Morning"],
        values: [[0, 0, 12]],
      }),
      buildScatterplot({
        title: "Value and risk",
        xLabel: "Value",
        yLabel: "Risk",
        rows: [[10, 2, "A"]],
      }),
    ];

    for (const template of templates) {
      expect(template.table.rows.length).toBeGreaterThan(0);
      expect(template.table.columns.length).toBeGreaterThan(1);
      expect(template.table.rows.every((row) => row.length === template.table.columns.length))
        .toBe(true);
      expect(() => assertSafeStructuredValue(template.option)).not.toThrow();
      expect(JSON.stringify(template.option)).not.toContain("formatter");
    }
  });
});

describe("structured option safety", () => {
  it("rejects executable formatters", () => {
    expect(() => assertSafeStructuredValue({ tooltip: { formatter: () => "unsafe" } }))
      .toThrow(/Executable value/);
  });

  it("rejects circular and non-plain option data", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => assertSafeStructuredValue(circular)).toThrow(/Circular value/);
    expect(() => assertSafeStructuredValue({ date: new Date() })).toThrow(/plain structured/);
  });

  it("enforces bounded data", () => {
    expect(() => assertSafeStructuredValue(
      { series: [{ data: [1, 2, 3] }] },
      { maxRows: 2 },
    )).toThrow(/data rows/);
    expect(() => assertSafeStructuredValue(
      { series: [{}, {}] },
      { maxSeries: 1 },
    )).toThrow(/series/);
    expect(() => assertSafeStructuredValue(
      { title: { text: "too long" } },
      { maxStringLength: 3 },
    )).toThrow(/characters/);
    expect(() => assertSafeStructuredValue(
      { a: 1, b: 2 },
      { maxValues: 2 },
    )).toThrow(/values/);
  });
});
