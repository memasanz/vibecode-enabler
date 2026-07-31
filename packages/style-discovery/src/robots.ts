export interface RobotsRules {
  isAllowed(pathname: string): boolean;
}

interface Rule {
  allow: boolean;
  path: string;
}

export function parseRobots(text: string, userAgent: string): RobotsRules {
  const groups: Array<{ agents: string[]; rules: Rule[] }> = [];
  let current: { agents: string[]; rules: Rule[] } | undefined;
  let seenRule = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (line === "") continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "user-agent") {
      if (current === undefined || seenRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        seenRule = false;
      }
      current.agents.push(value.toLowerCase());
    } else if ((field === "allow" || field === "disallow") && current !== undefined) {
      seenRule = true;
      if (value !== "") current.rules.push({ allow: field === "allow", path: value });
    }
  }

  const agent = userAgent.toLowerCase();
  const specific = groups.filter((group) =>
    group.agents.some((candidate) => candidate !== "*" && agent.includes(candidate)),
  );
  const selected =
    specific.length > 0
      ? specific
      : groups.filter((group) => group.agents.includes("*"));
  const rules = selected.flatMap((group) => group.rules);

  return {
    isAllowed(pathname) {
      const matching = rules
        .filter((rule) => pathMatches(pathname, rule.path))
        .sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
      return matching[0]?.allow ?? true;
    },
  };
}

function pathMatches(pathname: string, pattern: string): boolean {
  const anchored = pattern.endsWith("$");
  const value = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(
    `^${value
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}${anchored ? "$" : ""}`,
  );
  return regex.test(pathname);
}
