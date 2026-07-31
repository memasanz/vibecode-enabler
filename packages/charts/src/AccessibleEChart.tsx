import { init, type ECharts } from "echarts/core";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import "./echarts.js";
import { AccessibleDataTable } from "./AccessibleDataTable.js";
import { assertSafeStructuredValue } from "./safety.js";
import type { AccessibleEChartProps, ChartThemeTokens } from "./types.js";

function toEChartsTheme(tokens: ChartThemeTokens | undefined): object | undefined {
  if (!tokens) return undefined;
  return {
    color: tokens.palette,
    backgroundColor: tokens.background,
    textStyle: { color: tokens.text, fontFamily: tokens.fontFamily },
    title: { textStyle: { color: tokens.text }, subtextStyle: { color: tokens.mutedText } },
    categoryAxis: {
      axisLine: { lineStyle: { color: tokens.axis } },
      axisLabel: { color: tokens.mutedText },
      splitLine: { lineStyle: { color: tokens.grid } },
    },
    valueAxis: {
      axisLine: { lineStyle: { color: tokens.axis } },
      axisLabel: { color: tokens.mutedText },
      splitLine: { lineStyle: { color: tokens.grid } },
    },
  };
}

export function AccessibleEChart({
  option,
  title,
  description,
  table,
  className,
  style,
  height = 360,
  loading = false,
  loadingLabel = "Loading chart",
  empty = false,
  emptyLabel = "No data available",
  error = null,
  showTable = false,
  theme,
  bounds,
  onChartReady,
}: AccessibleEChartProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ECharts | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const headingId = useId();
  const descriptionId = useId();
  const themeKey = JSON.stringify(theme ?? {});
  const echartsTheme = useMemo(() => toEChartsTheme(theme), [themeKey]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const chart = init(host, echartsTheme, { renderer: "canvas" });
    chartRef.current = chart;
    onChartReady?.(chart);

    const observer = new ResizeObserver(() => {
      if (!chart.isDisposed()) chart.resize();
    });
    observer.observe(host);

    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [echartsTheme, onChartReady]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (loading && !empty && !error) {
      chart.showLoading("default", { text: loadingLabel });
    } else {
      chart.hideLoading();
    }

    if (loading || empty || error) {
      setValidationError(null);
      chart.clear();
      return;
    }

    try {
      assertSafeStructuredValue(option, bounds);
      setValidationError(null);
      chart.setOption({
        ...option,
        aria: {
          enabled: true,
          decal: { show: true },
          description,
        },
      }, { notMerge: true, lazyUpdate: true });
    } catch (caught) {
      chart.clear();
      setValidationError(caught instanceof Error ? caught.message : "Invalid chart option.");
    }
  }, [bounds, description, empty, error, loading, loadingLabel, option]);

  const displayedError = error ?? validationError;
  const status = displayedError ?? (empty ? emptyLabel : loading ? loadingLabel : null);

  return (
    <section className={className} style={style} aria-labelledby={headingId}>
      <h2 id={headingId} style={{
        border: 0, clip: "rect(0 0 0 0)", clipPath: "inset(50%)", height: 1,
        margin: -1, overflow: "hidden", padding: 0, position: "absolute", width: 1,
      }}>{title}</h2>
      <p id={descriptionId} style={{
        border: 0, clip: "rect(0 0 0 0)", clipPath: "inset(50%)", height: 1,
        margin: -1, overflow: "hidden", padding: 0, position: "absolute", width: 1,
      }}>{description}</p>
      <div
        ref={hostRef}
        role="img"
        aria-label={`${title}. ${description}`}
        aria-describedby={descriptionId}
        style={{ height, minHeight: 1, width: "100%" }}
      />
      {status && <div role={displayedError ? "alert" : "status"}>{status}</div>}
      <AccessibleDataTable data={table} visuallyHidden={!showTable} />
    </section>
  );
}
