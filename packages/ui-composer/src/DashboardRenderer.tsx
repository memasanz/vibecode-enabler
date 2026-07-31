import { AccessibleDataTable, AccessibleEChart } from "@vibecode/charts";
import type { CSSProperties, ReactNode } from "react";

import type { DashboardComponent, DashboardSpec, DashboardTheme } from "./types.js";

export interface DashboardRendererProps {
  readonly spec: DashboardSpec;
  readonly className?: string;
}

function componentStyle(
  component: DashboardComponent,
  theme: DashboardTheme | undefined,
): CSSProperties {
  return {
    gridColumn: `${component.position.column} / span ${component.position.columnSpan}`,
    gridRow: `${component.position.row} / span ${component.position.rowSpan}`,
    minWidth: 0,
    padding: "1rem",
    border: `1px solid ${theme?.border ?? "#d1d5db"}`,
    borderRadius: "0.75rem",
    background: theme?.surface ?? "#fff",
  };
}

function renderComponent(component: DashboardComponent): ReactNode {
  switch (component.kind) {
    case "chart":
      return (
        <AccessibleEChart
          title={component.title}
          description={component.description ?? component.table.caption}
          option={component.option}
          table={component.table}
        />
      );
    case "table":
      return <AccessibleDataTable data={component.table} />;
    case "kpi":
      return (
        <>
          <strong style={{ display: "block", fontSize: "2rem" }}>{component.value}</strong>
          {component.comparison ? <span>{component.comparison}</span> : null}
        </>
      );
    case "text":
      return <p>{component.body}</p>;
  }
}

export function DashboardRenderer({ spec, className }: DashboardRendererProps) {
  const themeStyle: CSSProperties = spec.theme
    ? {
        color: spec.theme.text,
        background: spec.theme.background,
        fontFamily: spec.theme.fontFamily === "serif"
          ? 'Georgia, "Times New Roman", serif'
          : spec.theme.fontFamily === "humanistSans"
            ? '"Arial Nova", "Segoe UI Variable", "Segoe UI", Arial, sans-serif'
            : '"Segoe UI", Aptos, Calibri, sans-serif',
        padding: "1.5rem",
      }
    : {};
  return (
    <section
      className={className}
      aria-labelledby={`${spec.id}-title`}
      style={themeStyle}
      data-theme={spec.theme?.name}
    >
      <header>
        <h1 id={`${spec.id}-title`} style={{ color: spec.theme?.primary }}>{spec.title}</h1>
        {spec.description ? <p style={{ color: spec.theme?.muted }}>{spec.description}</p> : null}
      </header>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${spec.columns}, minmax(0, 1fr))`,
          gridAutoRows: "minmax(8rem, auto)",
          gap: "1rem",
        }}
      >
        {spec.components.map((component) => (
          <article key={component.id} style={componentStyle(component, spec.theme)}>
            <h2 style={{ color: spec.theme?.primary }}>{component.title}</h2>
            {component.description
              ? <p style={{ color: spec.theme?.muted }}>{component.description}</p>
              : null}
            {renderComponent(component)}
          </article>
        ))}
      </div>
    </section>
  );
}
