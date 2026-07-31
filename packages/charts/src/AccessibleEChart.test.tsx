import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { chart, initMock } = vi.hoisted(() => ({
  chart: {
    clear: vi.fn(),
    dispose: vi.fn(),
    hideLoading: vi.fn(),
    isDisposed: vi.fn(() => false),
    resize: vi.fn(),
    setOption: vi.fn(),
    showLoading: vi.fn(),
  },
  initMock: vi.fn(),
}));

vi.mock("echarts/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("echarts/core")>();
  initMock.mockReturnValue(chart);
  return { ...actual, init: initMock };
});

import { AccessibleEChart } from "./AccessibleEChart.js";

class ResizeObserverMock implements ResizeObserver {
  disconnect = vi.fn();
  observe = vi.fn();
  unobserve = vi.fn();

  constructor(readonly callback: ResizeObserverCallback) {
    observers.push(this);
  }
}

const observers: ResizeObserverMock[] = [];
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const props = {
  title: "Revenue trend",
  description: "Revenue rose over two months.",
  option: { series: [{ type: "line" as const, data: [10, 20] }] },
  table: {
    caption: "Revenue data",
    columns: ["Month", "Revenue"],
    rows: [["Jan", 10], ["Feb", 20]],
  },
};

describe("AccessibleEChart", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    observers.length = 0;
  });
  afterEach(cleanup);

  it("initializes a chart and provides equivalent table content", () => {
    render(<AccessibleEChart {...props} />);
    expect(chart.setOption).toHaveBeenCalled();
    expect(chart.setOption).toHaveBeenCalledWith(
      expect.objectContaining({
        aria: expect.objectContaining({ enabled: true }),
      }),
      expect.objectContaining({ notMerge: true }),
    );
    expect(screen.getByRole("img")).toHaveAccessibleName(/Revenue trend/);
    expect(screen.getByRole("img")).toHaveAccessibleDescription(
      "Revenue rose over two months.",
    );
    expect(screen.getByRole("table", { hidden: true })).toHaveAccessibleName("Revenue data");
  });

  it("renders loading, empty, and error states with error precedence", () => {
    const { rerender } = render(<AccessibleEChart {...props} loading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading chart");
    expect(chart.showLoading).toHaveBeenCalled();
    rerender(<AccessibleEChart {...props} loading empty />);
    expect(screen.getByRole("status")).toHaveTextContent("No data available");
    expect(chart.hideLoading).toHaveBeenCalled();
    rerender(<AccessibleEChart {...props} error="Data unavailable" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Data unavailable");
    expect(chart.clear).toHaveBeenCalled();
  });

  it("rejects formatter functions", () => {
    render(<AccessibleEChart
      {...props}
      option={{ tooltip: { formatter: (() => "unsafe") as never } }}
    />);
    expect(screen.getByRole("alert")).toHaveTextContent("Executable value");
  });

  it("resizes responsively and disposes the observer and chart on unmount", () => {
    const { unmount } = render(<AccessibleEChart {...props} />);
    const observer = observers[0];
    expect(observer?.observe).toHaveBeenCalledWith(screen.getByRole("img"));
    observer?.callback([], observer);
    expect(chart.resize).toHaveBeenCalledOnce();

    chart.isDisposed.mockReturnValueOnce(true);
    observer?.callback([], observer);
    expect(chart.resize).toHaveBeenCalledOnce();

    unmount();
    expect(observer?.disconnect).toHaveBeenCalledOnce();
    expect(chart.dispose).toHaveBeenCalledOnce();
  });

  it("reinitializes with mapped theme tokens only when the theme changes", () => {
    const theme = {
      background: "#fff",
      text: "#111",
      mutedText: "#666",
      axis: "#999",
      grid: "#ddd",
      palette: ["#06c"],
      fontFamily: "Inter",
    };
    const { rerender } = render(<AccessibleEChart {...props} theme={theme} />);
    expect(initMock).toHaveBeenLastCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({
        color: ["#06c"],
        backgroundColor: "#fff",
        textStyle: { color: "#111", fontFamily: "Inter" },
      }),
      { renderer: "canvas" },
    );

    rerender(<AccessibleEChart {...props} theme={{ ...theme }} />);
    expect(initMock).toHaveBeenCalledOnce();
    rerender(<AccessibleEChart {...props} theme={{ ...theme, background: "#000" }} />);
    expect(chart.dispose).toHaveBeenCalledOnce();
    expect(initMock).toHaveBeenCalledTimes(2);
  });
});
