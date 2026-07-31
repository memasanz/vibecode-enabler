import { describe, expect, it } from "vitest";

import {
  assertPublicDns,
  DiscoverySecurityError,
  isAllowedPath,
  isBlockedAddress,
  parseAndValidateUrl,
} from "./security.js";

describe("URL and SSRF protections", () => {
  it.each([
    "http://example.com",
    "https://user:secret@example.com",
    "https://127.0.0.1",
    "https://[::1]",
    "https://user:password@example.com",
    "https://localhost",
    "https://service.internal",
    "https://example.com:8443",
  ])("rejects %s", (value) => {
    expect(() => parseAndValidateUrl(value)).toThrow(DiscoverySecurityError);
  });

  it("allows a policy-approved nonstandard port", () => {
    expect(parseAndValidateUrl("https://example.com:8443/a", { allowedPorts: [8443] }).port).toBe(
      "8443",
    );
  });

  it.each([
    { maxRedirects: -1 },
    { maxRedirects: 11 },
    { maxBodyBytes: 0 },
    { maxCssBytes: 5_000_001 },
    { requestTimeoutMs: 99 },
    { minRequestIntervalMs: -1 },
    { minRequestIntervalMs: 60_001 },
    { maxStylesheetsPerPage: 101 },
    { allowedPorts: [0] },
    { allowedPorts: [65_536] },
  ])("rejects unsafe policy bounds: %o", (policy) => {
    expect(() => parseAndValidateUrl("https://example.com", policy)).toThrow(
      DiscoverySecurityError,
    );
  });

  it.each([
    "0.0.0.0",
    "10.0.0.1",
    "100.64.1.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "192.0.2.1",
    "192.88.99.1",
    "198.18.0.1",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "::",
    "::1",
    "fc00::1",
    "fe80::1",
    "ff02::1",
    "64:ff9b:1::1",
    "100::1",
    "2001:2::1",
    "2001:10::1",
    "2001:db8::1",
    "::ffff:127.0.0.1",
  ])("blocks non-public address %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])(
    "allows public address %s",
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );

  it("rejects a hostname if any DNS answer is non-public", async () => {
    await expect(
      assertPublicDns(new URL("https://example.com"), {
        resolve: async () => ["93.184.216.34", "127.0.0.1"],
      }),
    ).rejects.toThrow("non-public");
  });

  it("rejects empty DNS results and preserves all public answers", async () => {
    await expect(
      assertPublicDns(new URL("https://example.com"), { resolve: async () => [] }),
    ).rejects.toThrow("did not resolve");
    await expect(
      assertPublicDns(new URL("https://example.com"), {
        resolve: async () => ["93.184.216.34", "2606:4700:4700::1111"],
      }),
    ).resolves.toEqual(["93.184.216.34", "2606:4700:4700::1111"]);
  });

  it("uses path-segment-aware allowlisting", () => {
    expect(isAllowedPath("/products/item", ["/products"])).toBe(true);
    expect(isAllowedPath("/products-legacy", ["/products"])).toBe(false);
  });
});
