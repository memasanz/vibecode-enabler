import type { DashboardSpec, GeneratedFile } from "./types.js";
import { validateDashboardSpec } from "./validation.js";

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function componentName(id: string): string {
  return id
    .split("-")
    .map((part) => `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`)
    .join("");
}

export function generateDashboardFiles(
  spec: DashboardSpec,
  basePath = "src/generated",
): readonly GeneratedFile[] {
  validateDashboardSpec(spec);
  const name = componentName(spec.id);
  const serialized = stableJson(spec);

  return [
    {
      path: `${basePath}/${name}.spec.json`,
      content: `${JSON.stringify(JSON.parse(serialized), null, 2)}\n`,
    },
    {
      path: `${basePath}/${name}.tsx`,
      content: [
        'import { DashboardRenderer } from "@vibecode/ui-composer";',
        'import type { DashboardSpec } from "@vibecode/ui-composer";',
        "",
        `const spec = ${JSON.stringify(JSON.parse(serialized), null, 2)} as const satisfies DashboardSpec;`,
        "",
        `export function ${name}() {`,
        "  return <DashboardRenderer spec={spec} />;",
        "}",
        "",
      ].join("\n"),
    },
  ];
}
