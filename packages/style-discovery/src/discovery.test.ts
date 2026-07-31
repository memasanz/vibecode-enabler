import { describe, expect, it } from "vitest";

import { discoverWebsiteStyle } from "./discovery.js";
import { DiscoverySecurityError } from "./security.js";
import type { DnsResolver, FetchRequest, FetchResponse, Fetcher } from "./types.js";

interface MockReply {
  status?: number;
  type?: string;
  body?: string;
  location?: string;
  declaredLength?: number;
}

class MockFetcher implements Fetcher {
  readonly requests: Array<{ url: string; request: FetchRequest }> = [];

  constructor(private readonly replies: Readonly<Record<string, MockReply>>) {}

  async fetch(url: URL, request: FetchRequest): Promise<FetchResponse> {
    this.requests.push({ url: url.toString(), request });
    const reply = this.replies[url.toString()];
    if (reply === undefined) throw new Error(`No mock reply for ${url}`);
    const bytes = new TextEncoder().encode(reply.body ?? "");
    return {
      status: reply.status ?? 200,
      headers: {
        "content-type": reply.type ?? "text/html; charset=utf-8",
        "content-length": String(reply.declaredLength ?? bytes.byteLength),
        location: reply.location,
      },
      body: chunks(bytes),
    };
  }
}

const publicDns: DnsResolver = { resolve: async () => ["93.184.216.34"] };

describe("authorized discovery", () => {
  it("crawls bounded same-origin pages and emits review-required normalized output", async () => {
    const fetcher = new MockFetcher({
      "https://example.com/robots.txt": {
        type: "text/plain",
        body: "User-agent: *\nDisallow: /private",
      },
      "https://example.com/": {
        body: `
          <style>:root { color: #123; font-size: 16px }</style>
          <link rel="stylesheet" href="/site.css">
          <a href="/about">About</a>
          <a href="/private/data">Private</a>
          <a href="https://other.example/">Other</a>
        `,
      },
      "https://example.com/site.css": {
        type: "text/css",
        body: ".btn { color: #112233; padding: 8px; border-radius: 4px }",
      },
      "https://example.com/about": {
        body: '<div style="margin: 1rem; box-shadow: 0 1px 3px #000">About</div>',
      },
    });
    const report = await discoverWebsiteStyle(
      {
        sourceUrl: "https://example.com/",
        authorized: true,
        customerConfirmation: "Customer ticket 42 <approved>",
        allowlistedPaths: ["/"],
        maxPages: 2,
      },
      { fetcher, dnsResolver: publicDns, sleep: async () => undefined, now: () => 0 },
      { minRequestIntervalMs: 0 },
    );

    expect(report.reviewStatus).toBe("human_review_required");
    expect(report.pagesVisited).toEqual(["https://example.com/", "https://example.com/about"]);
    expect(report.tokens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "color", value: "#112233" }),
        expect.objectContaining({ category: "spacing", value: "8px" }),
      ]),
    );
    expect(report.componentCues).toEqual([
      expect.objectContaining({ component: "button" }),
    ]);
    expect(report.authorizationConfirmation).toBe("Customer ticket 42 approved");
    expect(fetcher.requests.map(({ url }) => url)).not.toContain(
      "https://example.com/private/data",
    );
    expect(fetcher.requests.every(({ request }) => !("cookie" in request.headers))).toBe(true);
    expect(JSON.stringify(report)).not.toContain("<style>");
  });

  it("revalidates DNS and blocks rebinding across a same-origin redirect", async () => {
    const fetcher = new MockFetcher({
      "https://example.com/robots.txt": { type: "text/plain", body: "User-agent: *\nAllow: /" },
      "https://example.com/": {
        status: 302,
        location: "/latest",
      },
    });
    let resolutions = 0;
    const dns: DnsResolver = {
      resolve: async () => {
        resolutions += 1;
        return resolutions >= 3 ? ["169.254.169.254"] : ["93.184.216.34"];
      },
    };
    await expect(
      discoverWebsiteStyle(
        {
          sourceUrl: "https://example.com/",
          authorized: true,
          customerConfirmation: "approved",
          allowlistedPaths: ["/"],
          maxPages: 1,
        },
        { fetcher, dnsResolver: dns },
        { minRequestIntervalMs: 0 },
      ),
    ).rejects.toThrow("non-public");
  });

  it("rejects a cross-origin redirect before requesting its destination", async () => {
    const fetcher = new MockFetcher({
      "https://example.com/robots.txt": { type: "text/plain", body: "User-agent: *\nAllow: /" },
      "https://example.com/": { status: 302, location: "https://other.example/" },
    });
    await expect(
      discoverWebsiteStyle(
        {
          sourceUrl: "https://example.com/",
          authorized: true,
          customerConfirmation: "approved",
          allowlistedPaths: ["/"],
          maxPages: 1,
        },
        { fetcher, dnsResolver: publicDns },
        { minRequestIntervalMs: 0 },
      ),
    ).rejects.toThrow("Cross-origin");
    expect(fetcher.requests.map(({ url }) => url)).not.toContain("https://other.example/");
  });

  it("enforces redirect limits and rate-limits every outbound request", async () => {
    const fetcher = new MockFetcher({
      "https://example.com/robots.txt": { type: "text/plain", body: "User-agent: *\nAllow: /" },
      "https://example.com/": { status: 302, location: "/one" },
      "https://example.com/one": { status: 302, location: "/two" },
    });
    const waits: number[] = [];
    let now = 1_000;

    await expect(
      discoverWebsiteStyle(
        {
          sourceUrl: "https://example.com/",
          authorized: true,
          customerConfirmation: "approved",
          allowlistedPaths: ["/"],
          maxPages: 1,
        },
        {
          fetcher,
          dnsResolver: publicDns,
          now: () => now,
          sleep: async (milliseconds) => {
            waits.push(milliseconds);
            now += milliseconds;
          },
        },
        { maxRedirects: 1, minRequestIntervalMs: 250 },
      ),
    ).rejects.toThrow("Redirect limit");
    expect(waits).toEqual([250, 250]);
    expect(fetcher.requests.map(({ request }) => request.resolvedAddress))
      .toEqual(["93.184.216.34", "93.184.216.34", "93.184.216.34"]);
  });

  it("rejects missing authorization, oversized bodies, and non-HTML pages", async () => {
    const base = {
      sourceUrl: "https://example.com/",
      authorized: true as const,
      customerConfirmation: "approved",
      allowlistedPaths: ["/"],
      maxPages: 1,
    };
    await expect(
      discoverWebsiteStyle(
        { ...base, authorized: false as never },
        { fetcher: new MockFetcher({}), dnsResolver: publicDns },
      ),
    ).rejects.toThrow("authorization");

    for (const reply of [
      { type: "text/html", declaredLength: 9999 },
      { type: "text/html", declaredLength: 1, body: "x".repeat(101) },
      { type: "application/json", body: "{}" },
    ]) {
      const fetcher = new MockFetcher({
        "https://example.com/robots.txt": {
          type: "text/plain",
          body: "User-agent: *\nAllow: /",
        },
        "https://example.com/": reply,
      });
      await expect(
        discoverWebsiteStyle(
          base,
          { fetcher, dnsResolver: publicDns },
          { maxBodyBytes: 100, minRequestIntervalMs: 0 },
        ),
      ).rejects.toBeInstanceOf(DiscoverySecurityError);
    }
  });

  it("fails closed when robots.txt is unavailable or disallows the page", async () => {
    for (const robots of [
      { status: 404, type: "text/plain", body: "" },
      { type: "text/plain", body: "User-agent: *\nDisallow: /" },
    ]) {
      const fetcher = new MockFetcher({ "https://example.com/robots.txt": robots });
      await expect(
        discoverWebsiteStyle(
          {
            sourceUrl: "https://example.com/",
            authorized: true,
            customerConfirmation: "approved",
            allowlistedPaths: ["/"],
            maxPages: 1,
          },
          { fetcher, dnsResolver: publicDns },
          { minRequestIntervalMs: 0 },
        ),
      ).rejects.toBeInstanceOf(DiscoverySecurityError);
    }
  });

  it.each([
    { allowlistedPaths: [], maxPages: 1 },
    { allowlistedPaths: ["/safe/../private"], maxPages: 1 },
    { allowlistedPaths: ["/safe?query"], maxPages: 1 },
    { allowlistedPaths: ["/safe\\child"], maxPages: 1 },
    { allowlistedPaths: Array.from({ length: 33 }, (_, index) => `/path-${index}`), maxPages: 1 },
    { allowlistedPaths: ["/"], maxPages: 0 },
    { allowlistedPaths: ["/"], maxPages: 51 },
    { allowlistedPaths: ["/"], maxPages: 1.5 },
  ])("rejects invalid crawl bounds: %o", async ({ allowlistedPaths, maxPages }) => {
    await expect(
      discoverWebsiteStyle(
        {
          sourceUrl: "https://example.com/",
          authorized: true,
          customerConfirmation: "approved",
          allowlistedPaths,
          maxPages,
        },
        { fetcher: new MockFetcher({}), dnsResolver: publicDns },
      ),
    ).rejects.toBeInstanceOf(DiscoverySecurityError);
  });
});

async function* chunks(bytes: Uint8Array): AsyncIterable<Uint8Array> {
  const midpoint = Math.ceil(bytes.byteLength / 2);
  yield bytes.slice(0, midpoint);
  yield bytes.slice(midpoint);
}
