import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@vibecode/charts", () => ({
  AccessibleEChart: ({ title }: { readonly title: string }) => <h3>{title}</h3>,
}));

import { EmbeddedPreview, renderDigest } from "./EmbeddedPreview.js";

function buildSite(options: {
  readonly theme?: string;
  readonly style?: string;
  readonly heading?: string;
  readonly signature?: string;
}): HTMLElement {
  const root = document.createElement("div");
  root.className = `embedded-site embedded-site--${options.style ?? "corporate"}`;
  root.setAttribute("data-theme", options.theme ?? "slate");
  root.setAttribute("style", "--cp-accent: #0f62fe;");
  root.innerHTML = `
    <h1>${options.heading ?? "Workforce report"}</h1>
    <section data-render-signature="${options.signature ?? "Revenue|line:#0f62fe|12"}"></section>
  `;
  return root;
}

describe("render digest", () => {
  it("is stable when nothing about the rendered site changes", () => {
    expect(renderDigest(buildSite({}))).toBe(renderDigest(buildSite({})));
  });

  it("changes when visible text changes", () => {
    expect(renderDigest(buildSite({ heading: "Revenue report" })))
      .not.toBe(renderDigest(buildSite({})));
  });

  it("changes when the theme changes without any text change", () => {
    expect(renderDigest(buildSite({ theme: "midnight" })))
      .not.toBe(renderDigest(buildSite({})));
  });

  it("changes when only the chart type changes", () => {
    expect(renderDigest(buildSite({ signature: "Revenue|scatter:#0f62fe|12" })))
      .not.toBe(renderDigest(buildSite({})));
  });

  it("changes when only a series colour changes", () => {
    expect(renderDigest(buildSite({ signature: "Revenue|line:#d13438|12" })))
      .not.toBe(renderDigest(buildSite({})));
  });

  it("ignores insignificant whitespace differences", () => {
    const spaced = buildSite({});
    spaced.innerHTML = spaced.innerHTML.replace(/\n/gu, "\n   ");
    expect(renderDigest(spaced)).toBe(renderDigest(buildSite({})));
  });
});

const theme = {
  name: "slate",
  primary: "#0043ce",
  accent: "#0f62fe",
  background: "#ffffff",
  surface: "#f4f4f4",
  text: "#161616",
  muted: "#525252",
  border: "#e0e0e0",
  fontFamily: "sans",
  headingWeight: 600,
  cornerStyle: "rounded",
  navigationStyle: "surface",
  heroStyle: "surface",
  density: "comfortable",
} as const;

function previewModel(overrides: Record<string, unknown>) {
  return {
    reportTitle: "Workforce report",
    filename: "workforce.xlsx",
    style: "corporate",
    theme,
    revision: 1,
    profile: {
      shape: { rows: 12, columns: 3 },
      fields: [],
      sample_rows: [{ month: "2026-01-01", revenue: 120000 }],
      privacy_warnings: [],
      quality_findings: [],
    },
    proposals: [{
      id: "line-month-revenue",
      title: "Revenue over month",
      visualization: "line",
      confidence: 0.9,
      rationale: ["Month is temporal."],
      warnings: [],
      fields: { x: "month", y: "revenue" },
      echarts_options: { series: [{ type: "line" }] },
      accessibility: {},
      composer: {},
    }],
    ...overrides,
  };
}

describe("embedded preview render confirmation", () => {
  async function sendAndCapture(
    posted: { type?: unknown; changed?: unknown; digest?: unknown }[],
    model: Record<string, unknown>,
  ) {
    const before = posted.length;
    window.dispatchEvent(new MessageEvent("message", {
      origin: window.location.origin,
      data: { type: "vibecode-preview", payload: model },
    }));
    await waitFor(() => expect(posted.length).toBeGreaterThan(before), { timeout: 2000 });
    return posted.at(-1)!;
  }

  it("reports changed=false for a no-op edit and changed=true for a real one", async () => {
    const posted: { type?: unknown; changed?: unknown; digest?: unknown }[] = [];
    vi.spyOn(window.parent, "postMessage").mockImplementation((message: unknown) => {
      const entry = message as { type?: unknown };
      if (entry.type === "vibecode-preview-applied") {
        posted.push(entry as { type?: unknown; changed?: unknown; digest?: unknown });
      }
    });

    render(<EmbeddedPreview />);

    const first = await sendAndCapture(posted, previewModel({ revision: 1 }));
    expect(first.changed).toBe(false);

    // Revision bump with identical content must NOT be reported as applied.
    const noop = await sendAndCapture(posted, previewModel({ revision: 2 }));
    expect(noop.changed).toBe(false);
    expect(noop.digest).toBe(first.digest);

    // A real title edit must be reported as applied.
    const real = await sendAndCapture(
      posted,
      previewModel({ revision: 3, reportTitle: "Revenue report" }),
    );
    expect(real.changed).toBe(true);
    expect(real.digest).not.toBe(first.digest);

    // A chart-type swap changes no visible text, but must still be detected.
    const swapped = await sendAndCapture(posted, previewModel({
      revision: 4,
      reportTitle: "Revenue report",
      proposals: [{
        ...previewModel({}).proposals[0],
        visualization: "scatter",
        echarts_options: { series: [{ type: "scatter" }] },
      }],
    }));
    expect(swapped.changed).toBe(true);
    expect(swapped.digest).not.toBe(real.digest);

    vi.restoreAllMocks();
  });
});
