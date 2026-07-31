import { assertSafeStructuredValue } from "@vibecode/charts";

import type { DashboardSpec, GridPosition } from "./types.js";

const SAFE_ID = /^[a-z][a-z0-9-]{0,62}$/;
const SAFE_COLOR = /^#[0-9a-f]{6}$/i;

function assertId(value: string, field: string): void {
  if (!SAFE_ID.test(value)) {
    throw new Error(`${field} must be a lowercase kebab-case identifier`);
  }
}

function assertPosition(position: GridPosition, columns: number, id: string): void {
  if (
    !Number.isInteger(position.column)
    || !Number.isInteger(position.row)
    || !Number.isInteger(position.columnSpan)
    || !Number.isInteger(position.rowSpan)
    || position.column < 1
    || position.row < 1
    || position.columnSpan < 1
    || position.rowSpan < 1
    || position.column + position.columnSpan - 1 > columns
  ) {
    throw new Error(`Component ${id} has an invalid grid position`);
  }
}

export function validateDashboardSpec(spec: DashboardSpec): DashboardSpec {
  if (spec.schemaVersion !== "1.0") throw new Error("Unsupported dashboard schema version");
  assertId(spec.id, "Dashboard id");
  if (!spec.title.trim()) throw new Error("Dashboard title is required");
  if (spec.theme) {
    if (!spec.theme.name.trim() || spec.theme.name.length > 100) {
      throw new Error("Dashboard theme requires a valid name");
    }
    for (const [name, color] of Object.entries({
      primary: spec.theme.primary,
      accent: spec.theme.accent,
      background: spec.theme.background,
      surface: spec.theme.surface,
      text: spec.theme.text,
      muted: spec.theme.muted,
      border: spec.theme.border,
    })) {
      if (typeof color !== "string" || !SAFE_COLOR.test(color)) {
        throw new Error(`Dashboard theme ${name} must be a six-digit hex color`);
      }
    }
  }
  if (!Number.isInteger(spec.columns) || spec.columns < 1 || spec.columns > 12) {
    throw new Error("Dashboard columns must be an integer from 1 to 12");
  }
  if (spec.components.length === 0 || spec.components.length > 40) {
    throw new Error("Dashboard must contain between 1 and 40 components");
  }

  const ids = new Set<string>();
  for (const component of spec.components) {
    assertId(component.id, "Component id");
    if (ids.has(component.id)) throw new Error(`Duplicate component id: ${component.id}`);
    ids.add(component.id);
    if (!component.title.trim()) throw new Error(`Component ${component.id} requires a title`);
    assertPosition(component.position, spec.columns, component.id);
    if (component.binding) {
      assertId(component.binding.queryId, `Query id for ${component.id}`);
      assertSafeStructuredValue(component.binding.filters ?? {});
    }
    if (component.kind === "chart") {
      assertSafeStructuredValue(component.option);
      assertSafeStructuredValue(component.table);
    } else if (component.kind === "table") {
      assertSafeStructuredValue(component.table);
    }
  }

  const filterIds = new Set<string>();
  for (const filter of spec.filters ?? []) {
    assertId(filter.id, "Filter id");
    if (filterIds.has(filter.id)) throw new Error(`Duplicate filter id: ${filter.id}`);
    filterIds.add(filter.id);
    if (!filter.label.trim() || !filter.field.trim()) {
      throw new Error(`Filter ${filter.id} requires a label and field`);
    }
  }

  return spec;
}
