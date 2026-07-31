import { sanitizeText } from "./security.js";
import type {
  ComponentCue,
  DesignToken,
  Provenance,
  TokenCategory,
} from "./types.js";

interface Observation {
  category: TokenCategory;
  value: string;
  provenance: Provenance;
}

const PROPERTY_CATEGORIES: Readonly<Record<string, TokenCategory | undefined>> = {
  color: "color",
  "background-color": "color",
  "border-color": "color",
  "font-family": "fontFamily",
  "font-size": "fontSize",
  "font-weight": "fontWeight",
  "line-height": "lineHeight",
  margin: "spacing",
  "margin-top": "spacing",
  "margin-right": "spacing",
  "margin-bottom": "spacing",
  "margin-left": "spacing",
  padding: "spacing",
  "padding-top": "spacing",
  "padding-right": "spacing",
  "padding-bottom": "spacing",
  "padding-left": "spacing",
  gap: "spacing",
  "row-gap": "spacing",
  "column-gap": "spacing",
  "border-radius": "radius",
  "box-shadow": "shadow",
};

export interface ExtractedPage {
  links: string[];
  stylesheets: string[];
  inlineCss: string[];
}

export class StyleAccumulator {
  readonly #observations: Observation[] = [];
  readonly #cues: ComponentCue[] = [];

  addCss(css: string, sourceUrl: string, sourceType: "html" | "stylesheet"): void {
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const rulePattern = /([^{}@]+)\{([^{}]+)\}/g;
    for (const match of clean.matchAll(rulePattern)) {
      const selector = sanitizeText(match[1] ?? "", 160);
      const body = match[2] ?? "";
      const properties = parseDeclarations(body);
      for (const [property, rawValue] of Object.entries(properties)) {
        const category = PROPERTY_CATEGORIES[property];
        if (category === undefined) continue;
        for (const value of normalizeValues(category, rawValue)) {
          this.#observations.push({
            category,
            value,
            provenance: { sourceUrl, sourceType, selector, property },
          });
        }
      }
      const component = classifySelector(selector);
      if (component !== undefined) {
        const relevant = Object.fromEntries(
          Object.entries(properties)
            .filter(([property]) => PROPERTY_CATEGORIES[property] !== undefined)
            .slice(0, 12)
            .map(([property, value]) => [property, sanitizeText(value, 120)]),
        );
        if (Object.keys(relevant).length > 0) {
          this.#cues.push({
            component,
            confidence: selectorConfidence(selector, component),
            properties: relevant,
            provenance: [
              { sourceUrl, sourceType, selector, property: "selector-pattern" },
            ],
          });
        }
      }
    }
  }

  tokens(): DesignToken[] {
    const grouped = new Map<string, Observation[]>();
    for (const observation of this.#observations) {
      const key = `${observation.category}\0${observation.value}`;
      grouped.set(key, [...(grouped.get(key) ?? []), observation]);
    }
    return [...grouped.values()]
      .map((items) => {
        const first = items[0];
        if (first === undefined) throw new Error("Unexpected empty token group");
        return {
          category: first.category,
          value: first.value,
          occurrences: items.length,
          confidence: Math.min(0.98, 0.45 + Math.log2(items.length + 1) * 0.12),
          provenance: sortedProvenance(items.map(({ provenance }) => provenance)).slice(0, 8),
        };
      })
      .sort((a, b) =>
        b.occurrences - a.occurrences ||
        a.category.localeCompare(b.category) ||
        a.value.localeCompare(b.value));
  }

  componentCues(): ComponentCue[] {
    const grouped = new Map<string, ComponentCue[]>();
    for (const cue of this.#cues) {
      const key = `${cue.component}\0${JSON.stringify(cue.properties)}`;
      grouped.set(key, [...(grouped.get(key) ?? []), cue]);
    }
    return [...grouped.values()]
      .map((cues) => {
        const first = cues[0];
        if (first === undefined) throw new Error("Unexpected empty cue group");
        return {
          ...first,
          confidence: Math.min(0.98, first.confidence + (cues.length - 1) * 0.05),
          provenance: sortedProvenance(cues.flatMap(({ provenance }) => provenance)).slice(0, 8),
        };
      })
      .sort((a, b) =>
        b.confidence - a.confidence ||
        a.component.localeCompare(b.component) ||
        JSON.stringify(a.properties).localeCompare(JSON.stringify(b.properties)));
  }
}

export function extractPage(html: string, pageUrl: URL): ExtractedPage {
  const withoutScripts = html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, "");
  const links: string[] = [];
  const stylesheets: string[] = [];
  const inlineCss: string[] = [];

  for (const match of withoutScripts.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    const resolved = resolveHttpUrl(match[1], pageUrl);
    if (resolved !== undefined) links.push(resolved);
  }
  for (const match of withoutScripts.matchAll(/<link\b([^>]+)>/gi)) {
    const attributes = match[1] ?? "";
    if (!/\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["']/i.test(attributes)) continue;
    const href = attributes.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    const resolved = resolveHttpUrl(href, pageUrl);
    if (resolved !== undefined) stylesheets.push(resolved);
  }
  for (const match of withoutScripts.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) {
    inlineCss.push(match[1] ?? "");
  }
  for (const match of withoutScripts.matchAll(/\bstyle\s*=\s*["']([^"']+)["']/gi)) {
    inlineCss.push(`[style] { ${match[1] ?? ""} }`);
  }
  return {
    links: [...new Set(links)],
    stylesheets: [...new Set(stylesheets)],
    inlineCss,
  };
}

function resolveHttpUrl(value: string | undefined, base: URL): string | undefined {
  if (value === undefined) return undefined;
  try {
    const url = new URL(value, base);
    if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return undefined;
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

function parseDeclarations(body: string): Record<string, string> {
  const properties: Record<string, string> = {};
  for (const declaration of body.split(";")) {
    const separator = declaration.indexOf(":");
    if (separator < 1) continue;
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).replace(/!important/gi, "").trim();
    if (property !== "" && value !== "" && !/url\s*\(/i.test(value)) {
      properties[property] = value;
    }
  }
  return properties;
}

function normalizeValues(category: TokenCategory, rawValue: string): string[] {
  if (category === "color") {
    return [...rawValue.matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]{1,80}\)|hsla?\([^)]{1,80}\)|\b(?:transparent|currentcolor|black|white)\b/gi)]
      .map(([value]) => normalizeColor(value))
      .filter((value): value is string => value !== undefined);
  }
  if (category === "fontFamily") {
    return [rawValue.split(",")[0] ?? ""]
      .map((value) => value.replace(/["']/g, "").trim().toLowerCase())
      .filter(Boolean);
  }
  if (category === "fontWeight") {
    const value = rawValue.toLowerCase();
    const weights: Readonly<Record<string, string | undefined>> = {
      normal: "400",
      bold: "700",
      lighter: "300",
      bolder: "700",
    };
    return [/^[1-9]00$/.test(value) ? value : weights[value]].filter(
      (item): item is string => item !== undefined,
    );
  }
  if (category === "shadow") return [rawValue.replace(/\s+/g, " ").toLowerCase()];
  return [...rawValue.matchAll(/-?(?:\d*\.)?\d+(?:px|rem|em|%|vh|vw)?\b/gi)]
    .map(([value]) => normalizeLength(value))
    .filter((value): value is string => value !== undefined);
}

function normalizeColor(value: string): string | undefined {
  const lower = value.toLowerCase().replace(/\s+/g, "");
  const short = lower.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (short !== null) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return lower.length <= 80 ? lower : undefined;
}

function normalizeLength(value: string): string | undefined {
  const lower = value.toLowerCase();
  if (lower === "0" || /^0(?:px|rem|em|%|vh|vw)$/.test(lower)) return "0";
  const match = lower.match(/^(-?(?:\d*\.)?\d+)([a-z%]+)?$/);
  if (match === null) return undefined;
  const number = Number(match[1]);
  if (!Number.isFinite(number) || Math.abs(number) > 10000) return undefined;
  return `${Number(number.toFixed(4))}${match[2] ?? ""}`;
}

function classifySelector(selector: string): ComponentCue["component"] | undefined {
  const lower = selector.toLowerCase();
  if (/(^|[\s.#:[>+~])(button|btn)([\s.#:[>+~]|$)/.test(lower)) return "button";
  if (/(^|[\s.#:[>+~])(card|panel|tile)([\s.#:[>+~]|$)/.test(lower)) return "card";
  if (/(^|[\s.#:[>+~])(nav|navbar|navigation|menu)([\s.#:[>+~]|$)/.test(lower)) {
    return "navigation";
  }
  return undefined;
}

function selectorConfidence(selector: string, component: ComponentCue["component"]): number {
  const lower = selector.toLowerCase();
  if (new RegExp(`(^|\\s)${component === "navigation" ? "nav" : component}(\\b|[.:#[])`).test(lower)) {
    return 0.82;
  }
  return 0.68;
}

function sortedProvenance(items: Provenance[]): Provenance[] {
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) =>
      a.sourceUrl.localeCompare(b.sourceUrl) ||
      a.sourceType.localeCompare(b.sourceType) ||
      (a.selector ?? "").localeCompare(b.selector ?? "") ||
      a.property.localeCompare(b.property))
    .filter((item) => {
      const key = JSON.stringify(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
