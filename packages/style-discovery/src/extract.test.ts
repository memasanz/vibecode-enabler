import { describe, expect, it } from "vitest";

import { extractPage, StyleAccumulator } from "./extract.js";

describe("style normalization", () => {
  it("normalizes tokens, captures provenance, and identifies component cues", () => {
    const accumulator = new StyleAccumulator();
    accumulator.addCss(
      `
        .btn-primary { color: #ABC; padding: 0px 16.0000px; border-radius: 4px; }
        button { color: #aabbcc; font-family: "Inter", sans-serif; box-shadow: 0 1px 2px #000; }
        .card { background-image: url(secret.png); background-color: rgba(0, 0, 0, .5); }
        nav.menu { gap: 1rem; font-weight: bold; }
      `,
      "https://example.com/site.css",
      "stylesheet",
    );

    const color = accumulator.tokens().find((token) => token.value === "#aabbcc");
    expect(color?.occurrences).toBe(2);
    expect(color?.provenance[0]?.sourceUrl).toBe("https://example.com/site.css");
    expect(accumulator.tokens()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "spacing", value: "0" }),
        expect.objectContaining({ category: "spacing", value: "16px" }),
        expect.objectContaining({ category: "fontFamily", value: "inter" }),
        expect.objectContaining({ category: "fontWeight", value: "700" }),
      ]),
    );
    expect(accumulator.componentCues().map(({ component }) => component)).toEqual(
      expect.arrayContaining(["button", "card", "navigation"]),
    );
    expect(JSON.stringify(accumulator.tokens())).not.toContain("secret.png");
  });

  it("extracts only links and style text, excluding scripts", () => {
    const page = extractPage(
      `
        <a href="/two#fragment">Two</a>
        <link rel="stylesheet" href="/styles.css">
        <style>.card { padding: 1rem }</style>
        <script><a href="/evil">evil</a></script>
      `,
      new URL("https://example.com/one"),
    );
    expect(page.links).toEqual(["https://example.com/two"]);
    expect(page.stylesheets).toEqual(["https://example.com/styles.css"]);
    expect(page.inlineCss).toEqual([".card { padding: 1rem }"]);
  });

  it("emits deterministic token and provenance ordering independent of input order", () => {
    const first = new StyleAccumulator();
    const second = new StyleAccumulator();
    const observations = [
      [".b { font-size: 16px; color: #abc }", "https://example.com/b.css"],
      [".a { padding: 16px; color: #aabbcc }", "https://example.com/a.css"],
    ] as const;

    for (const [css, url] of observations) first.addCss(css, url, "stylesheet");
    for (const [css, url] of [...observations].reverse()) second.addCss(css, url, "stylesheet");

    expect(second.tokens()).toEqual(first.tokens());
    expect(first.tokens().find(({ value }) => value === "#aabbcc")?.provenance)
      .toEqual([
        expect.objectContaining({ sourceUrl: "https://example.com/a.css" }),
        expect.objectContaining({ sourceUrl: "https://example.com/b.css" }),
      ]);
    expect(first.tokens().filter(({ value }) => value === "16px").map(({ category }) => category))
      .toEqual(["fontSize", "spacing"]);
  });
});
