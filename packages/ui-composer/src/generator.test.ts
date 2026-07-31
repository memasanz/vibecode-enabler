import { describe, expect, it } from "vitest";

import { generateDashboardFiles } from "./generator.js";
import type { DashboardSpec } from "./types.js";
import { validateDashboardSpec } from "./validation.js";

const spec: DashboardSpec = {
  schemaVersion: "1.0",
  id: "customer-insights",
  title: "Customer insights",
  theme: {
    name: "Xylem inspired",
    primary: "#003b5c",
    accent: "#00a7b5",
    background: "#f4f8fa",
    surface: "#ffffff",
    text: "#172b35",
    muted: "#526871",
    border: "#c7d7de",
    fontFamily: "sans",
    headingWeight: 600,
    cornerStyle: "rounded",
    navigationStyle: "brand",
    heroStyle: "brand",
    density: "comfortable",
  },
  columns: 12,
  filters: [{ id: "segment", label: "Segment", field: "segment", kind: "select" }],
  components: [
    {
      id: "revenue",
      kind: "kpi",
      title: "Revenue",
      value: "$1.2M",
      position: { column: 1, row: 1, columnSpan: 3, rowSpan: 1 },
    },
    {
      id: "satisfaction-trend",
      kind: "chart",
      title: "Satisfaction trend",
      position: { column: 1, row: 2, columnSpan: 8, rowSpan: 3 },
      binding: { queryId: "monthly-csat" },
      option: {
        xAxis: { type: "category", data: ["Jan", "Feb"] },
        yAxis: { type: "value" },
        series: [{ type: "line", data: [72, 76] }],
      },
      table: {
        caption: "Monthly customer satisfaction",
        columns: ["Month", "CSAT"],
        rows: [["Jan", 72], ["Feb", 76]],
      },
    },
  ],
};

describe("dashboard composition", () => {
  it("validates and deterministically generates React and JSON files", () => {
    expect(validateDashboardSpec(spec)).toBe(spec);
    expect(generateDashboardFiles(spec)).toEqual(generateDashboardFiles(spec));
    expect(generateDashboardFiles(spec).map((file) => file.path)).toEqual([
      "src/generated/CustomerInsights.spec.json",
      "src/generated/CustomerInsights.tsx",
    ]);
    expect(generateDashboardFiles(spec)[0]?.content).toContain('"name": "Xylem inspired"');
  });

  it("rejects layouts that exceed the grid", () => {
    const invalid: DashboardSpec = {
      ...spec,
      components: [{
        ...spec.components[0]!,
        position: { column: 11, row: 1, columnSpan: 3, rowSpan: 1 },
      }],
    };
    expect(() => validateDashboardSpec(invalid)).toThrow("invalid grid position");
  });

  it("rejects executable values in chart options", () => {
    const chart = spec.components[1]!;
    if (chart.kind !== "chart") throw new Error("Expected chart fixture");
    const invalid: DashboardSpec = {
      ...spec,
      components: [{ ...chart, option: { formatter: () => "unsafe" } }],
    };
    expect(() => validateDashboardSpec(invalid)).toThrow();
  });
});
