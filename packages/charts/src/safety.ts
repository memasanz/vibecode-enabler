import type { DataBounds, DataValue } from "./types.js";

const DEFAULT_BOUNDS: Required<DataBounds> = {
  maxSeries: 24,
  maxRows: 10_000,
  maxValues: 100_000,
  maxStringLength: 2_000,
};

export function assertSafeStructuredValue(
  value: unknown,
  bounds: DataBounds = {},
): void {
  const limits = { ...DEFAULT_BOUNDS, ...bounds };
  let values = 0;
  let rows = 0;
  const ancestors = new WeakSet<object>();

  const visit = (current: unknown, path: string): void => {
    values += 1;
    if (values > limits.maxValues) {
      throw new RangeError(`Chart option exceeds ${limits.maxValues} values.`);
    }
    if (typeof current === "function") {
      throw new TypeError(`Executable value is not allowed at ${path}.`);
    }
    if (typeof current === "bigint" || typeof current === "symbol") {
      throw new TypeError(`Non-serializable value is not allowed at ${path}.`);
    }
    if (typeof current === "string" && current.length > limits.maxStringLength) {
      throw new RangeError(`String at ${path} exceeds ${limits.maxStringLength} characters.`);
    }
    if (Array.isArray(current)) {
      if (ancestors.has(current)) throw new TypeError(`Circular value is not allowed at ${path}.`);
      ancestors.add(current);
      if (path.endsWith(".series") && current.length > limits.maxSeries) {
        throw new RangeError(`Chart option exceeds ${limits.maxSeries} series.`);
      }
      if (path.endsWith(".source") || path.endsWith(".data")) {
        rows += current.length;
        if (rows > limits.maxRows) {
          throw new RangeError(`Chart option exceeds ${limits.maxRows} data rows.`);
        }
      }
      current.forEach((entry, index) => visit(entry, `${path}[${index}]`));
      ancestors.delete(current);
      return;
    }
    if (current !== null && typeof current === "object") {
      if (Object.getPrototypeOf(current) !== Object.prototype) {
        throw new TypeError(`Only plain structured objects are allowed at ${path}.`);
      }
      if (ancestors.has(current)) throw new TypeError(`Circular value is not allowed at ${path}.`);
      ancestors.add(current);
      for (const [key, entry] of Object.entries(current)) {
        if (key === "__proto__" || key === "prototype" || key === "constructor") {
          throw new TypeError(`Unsafe key is not allowed at ${path}.${key}.`);
        }
        visit(entry, `${path}.${key}`);
      }
      ancestors.delete(current);
    }
  };

  visit(value, "option");
}

export function formatTableValue(value: DataValue): string {
  if (value === null) return "No data";
  return typeof value === "number" ? new Intl.NumberFormat().format(value) : value;
}
