import { extractPage, StyleAccumulator } from "./extract.js";
import { SafeHttpClient } from "./fetch.js";
import { parseRobots } from "./robots.js";
import {
  DiscoverySecurityError,
  isAllowedPath,
  parseAndValidateUrl,
  sanitizeText,
} from "./security.js";
import type {
  DiscoveryDependencies,
  DiscoveryPolicy,
  DiscoveryReport,
  DiscoveryRequest,
} from "./types.js";

export async function discoverWebsiteStyle(
  request: DiscoveryRequest,
  dependencies: DiscoveryDependencies,
  policy: DiscoveryPolicy = {},
): Promise<DiscoveryReport> {
  validateRequest(request);
  const source = parseAndValidateUrl(request.sourceUrl, policy);
  if (!isAllowedPath(source.pathname, request.allowlistedPaths)) {
    throw new DiscoverySecurityError("Source URL is outside the path allowlist");
  }

  const client = new SafeHttpClient(dependencies, policy);
  const userAgent = policy.userAgent ?? "VibecodeStyleDiscovery/0.1";
  const robotsUrl = new URL("/robots.txt", source.origin);
  let robots = parseRobots("", userAgent);
  const warnings: string[] = [];
  try {
    const response = await client.get(robotsUrl, "robots", source.origin);
    robots = parseRobots(response.text, userAgent);
  } catch (error) {
    warnings.push(`robots.txt unavailable; crawl denied: ${safeError(error)}`);
    throw new DiscoverySecurityError(warnings[0] ?? "robots.txt unavailable");
  }
  if (!robots.isAllowed(source.pathname)) {
    throw new DiscoverySecurityError("robots.txt disallows the source URL");
  }

  const accumulator = new StyleAccumulator();
  const queued = [source.toString()];
  const seen = new Set<string>();
  const pagesVisited: string[] = [];
  const stylesheetLimit = policy.maxStylesheetsPerPage ?? 12;

  while (queued.length > 0 && pagesVisited.length < request.maxPages) {
    const candidate = queued.shift();
    if (candidate === undefined || seen.has(candidate)) continue;
    seen.add(candidate);
    const candidateUrl = parseAndValidateUrl(candidate, policy);
    if (
      candidateUrl.origin !== source.origin ||
      !isAllowedPath(candidateUrl.pathname, request.allowlistedPaths) ||
      !robots.isAllowed(candidateUrl.pathname)
    ) {
      continue;
    }

    try {
      const page = await client.get(candidateUrl, "html", source.origin);
      if (page.url.origin !== source.origin) {
        throw new DiscoverySecurityError("Page redirected outside the source origin");
      }
      if (!isAllowedPath(page.url.pathname, request.allowlistedPaths)) {
        throw new DiscoverySecurityError("Page redirected outside the path allowlist");
      }
      pagesVisited.push(publicUrl(page.url));
      const extracted = extractPage(page.text, page.url);
      for (const css of extracted.inlineCss) {
        accumulator.addCss(css, publicUrl(page.url), "html");
      }
      for (const stylesheet of extracted.stylesheets.slice(0, stylesheetLimit)) {
        const stylesheetUrl = parseAndValidateUrl(stylesheet, policy);
        if (stylesheetUrl.origin !== source.origin || !robots.isAllowed(stylesheetUrl.pathname)) {
          continue;
        }
        try {
          const css = await client.get(stylesheetUrl, "css", source.origin);
          if (css.url.origin !== source.origin) {
            throw new DiscoverySecurityError("Stylesheet redirected outside the source origin");
          }
          accumulator.addCss(css.text, publicUrl(css.url), "stylesheet");
        } catch (error) {
          warnings.push(`Skipped stylesheet ${publicUrl(stylesheetUrl)}: ${safeError(error)}`);
        }
      }
      for (const link of extracted.links) {
        const linkUrl = parseAndValidateUrl(link, policy);
        if (
          linkUrl.origin === source.origin &&
          isAllowedPath(linkUrl.pathname, request.allowlistedPaths) &&
          robots.isAllowed(linkUrl.pathname) &&
          !seen.has(linkUrl.toString())
        ) {
          queued.push(linkUrl.toString());
        }
      }
    } catch (error) {
      if (pagesVisited.length === 0) throw error;
      warnings.push(`Skipped page ${publicUrl(candidateUrl)}: ${safeError(error)}`);
    }
  }

  return {
    sourceOrigin: source.origin,
    authorizationConfirmation: sanitizeText(request.customerConfirmation, 200),
    generatedAt: new Date(dependencies.now?.() ?? Date.now()).toISOString(),
    reviewStatus: "human_review_required",
    pagesVisited,
    tokens: accumulator.tokens(),
    componentCues: accumulator.componentCues(),
    warnings: warnings.map((warning) => sanitizeText(warning, 300)),
  };
}

function validateRequest(request: DiscoveryRequest): void {
  if (request.authorized !== true) {
    throw new DiscoverySecurityError("Explicit authorization is required");
  }
  if (request.customerConfirmation.trim().length < 3) {
    throw new DiscoverySecurityError("Customer confirmation is required");
  }
  if (
    request.allowlistedPaths.length === 0 ||
    request.allowlistedPaths.length > 32 ||
    request.allowlistedPaths.some(
      (path) =>
        !path.startsWith("/") ||
        path.length > 256 ||
        path.includes("..") ||
        path.includes("?") ||
        path.includes("#") ||
        path.includes("\\"),
    )
  ) {
    throw new DiscoverySecurityError("A valid path allowlist is required");
  }
  if (!Number.isInteger(request.maxPages) || request.maxPages < 1 || request.maxPages > 50) {
    throw new DiscoverySecurityError("maxPages must be an integer from 1 through 50");
  }
}

function safeError(error: unknown): string {
  return sanitizeText(error instanceof Error ? error.message : "request failed", 160);
}

function publicUrl(url: URL): string {
  const sanitized = new URL(url);
  sanitized.search = "";
  sanitized.hash = "";
  return sanitized.toString();
}
