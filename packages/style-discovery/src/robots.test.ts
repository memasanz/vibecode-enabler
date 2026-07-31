import { describe, expect, it } from "vitest";

import { parseRobots } from "./robots.js";

describe("robots.txt", () => {
  it("honors the most specific matching rule", () => {
    const rules = parseRobots(
      `
        User-agent: *
        Disallow: /private/
        Allow: /private/public$
      `,
      "VibecodeStyleDiscovery",
    );
    expect(rules.isAllowed("/private/data")).toBe(false);
    expect(rules.isAllowed("/private/public")).toBe(true);
    expect(rules.isAllowed("/public")).toBe(true);
  });

  it("prefers a specific user-agent group", () => {
    const rules = parseRobots(
      `
        User-agent: *
        Allow: /
        User-agent: VibecodeStyleDiscovery
        Disallow: /
      `,
      "VibecodeStyleDiscovery/0.1",
    );
    expect(rules.isAllowed("/")).toBe(false);
  });

  it("prefers allow when matching rules have equal specificity", () => {
    const rules = parseRobots(
      `
        User-agent: *
        Disallow: /shared
        Allow: /shared
      `,
      "VibecodeStyleDiscovery",
    );
    expect(rules.isAllowed("/shared")).toBe(true);
  });

  it("supports wildcard and end-anchored rules while ignoring comments and empty rules", () => {
    const rules = parseRobots(
      `
        User-agent: *
        Disallow:
        Disallow: /*.json$
        Disallow: /reports/*
        Allow: /reports/public/
        # ignored
      `,
      "VibecodeStyleDiscovery",
    );
    expect(rules.isAllowed("/feed.json")).toBe(false);
    expect(rules.isAllowed("/feed.json?download=1")).toBe(true);
    expect(rules.isAllowed("/reports/private/today")).toBe(false);
    expect(rules.isAllowed("/reports/public/today")).toBe(true);
  });
});
