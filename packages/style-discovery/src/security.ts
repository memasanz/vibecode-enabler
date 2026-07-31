import { isIP } from "node:net";

import type { DiscoveryPolicy, DnsResolver } from "./types.js";

export class DiscoverySecurityError extends Error {
  override readonly name = "DiscoverySecurityError";
}

const BLOCKED_IPV4_RANGES: ReadonlyArray<readonly [number, number]> = [
  [ipv4("0.0.0.0"), ipv4("0.255.255.255")],
  [ipv4("10.0.0.0"), ipv4("10.255.255.255")],
  [ipv4("100.64.0.0"), ipv4("100.127.255.255")],
  [ipv4("127.0.0.0"), ipv4("127.255.255.255")],
  [ipv4("169.254.0.0"), ipv4("169.254.255.255")],
  [ipv4("172.16.0.0"), ipv4("172.31.255.255")],
  [ipv4("192.0.0.0"), ipv4("192.0.0.255")],
  [ipv4("192.0.2.0"), ipv4("192.0.2.255")],
  [ipv4("192.168.0.0"), ipv4("192.168.255.255")],
  [ipv4("192.88.99.0"), ipv4("192.88.99.255")],
  [ipv4("198.18.0.0"), ipv4("198.19.255.255")],
  [ipv4("198.51.100.0"), ipv4("198.51.100.255")],
  [ipv4("203.0.113.0"), ipv4("203.0.113.255")],
  [ipv4("224.0.0.0"), ipv4("255.255.255.255")],
];

function ipv4(address: string): number {
  return address.split(".").reduce((value, octet) => value * 256 + Number(octet), 0);
}

function normalizeIpv6(address: string): string[] {
  const lower = address.toLowerCase().split("%", 1)[0] ?? "";
  const [left = "", right = ""] = lower.split("::", 2);
  const leftParts = left === "" ? [] : left.split(":");
  const rightParts = right === "" ? [] : right.split(":");
  const missing = 8 - leftParts.length - rightParts.length;
  return [...leftParts, ...Array(Math.max(0, missing)).fill("0"), ...rightParts].map(
    (part) => part.padStart(4, "0"),
  );
}

export function isBlockedAddress(address: string): boolean {
  const mappedIpv4 = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (mappedIpv4 !== undefined) return isBlockedAddress(mappedIpv4);
  const family = isIP(address);
  if (family === 4) {
    const value = ipv4(address);
    return BLOCKED_IPV4_RANGES.some(([start, end]) => value >= start && value <= end);
  }
  if (family !== 6) return true;

  const parts = normalizeIpv6(address);
  const prefix = parts.join("");
  if (
    prefix === "00000000000000000000000000000000" ||
    prefix === "00000000000000000000000000000001" ||
    prefix.startsWith("fc") ||
    prefix.startsWith("fd") ||
    prefix.startsWith("fe8") ||
    prefix.startsWith("fe9") ||
    prefix.startsWith("fea") ||
    prefix.startsWith("feb") ||
    prefix.startsWith("ff") ||
    prefix.startsWith("0064ff9b0001") ||
    prefix.startsWith("0100000000000000") ||
    prefix.startsWith("200100") ||
    prefix.startsWith("200101") ||
    prefix.startsWith("20010db8")
  ) {
    return true;
  }
  if (prefix.startsWith("00000000000000000000ffff")) {
    const mapped = parts.slice(6).flatMap((part) => [
      Number.parseInt(part.slice(0, 2), 16),
      Number.parseInt(part.slice(2), 16),
    ]);
    return isBlockedAddress(mapped.join("."));
  }
  return false;
}

export function parseAndValidateUrl(input: string, policy: DiscoveryPolicy = {}): URL {
  validateDiscoveryPolicy(policy);
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new DiscoverySecurityError("Invalid source URL");
  }

  if (url.protocol !== "https:") {
    throw new DiscoverySecurityError("Only HTTPS URLs are allowed");
  }
  if (url.username !== "" || url.password !== "") {
    throw new DiscoverySecurityError("URL userinfo is not allowed");
  }
  const bareHostname =
    url.hostname.startsWith("[") && url.hostname.endsWith("]")
      ? url.hostname.slice(1, -1)
      : url.hostname;
  if (isIP(bareHostname) !== 0) {
    throw new DiscoverySecurityError("IP literal hosts are not allowed");
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new DiscoverySecurityError("Local hostnames are not allowed");
  }
  const port = url.port === "" ? 443 : Number(url.port);
  if (port !== 443 && !(policy.allowedPorts ?? []).includes(port)) {
    throw new DiscoverySecurityError(`Port ${port} is not allowed`);
  }
  url.hash = "";
  return url;
}

export function validateDiscoveryPolicy(policy: DiscoveryPolicy): void {
  assertBoundedInteger("maxRedirects", policy.maxRedirects, 0, 10);
  assertBoundedInteger("maxBodyBytes", policy.maxBodyBytes, 1, 10_000_000);
  assertBoundedInteger("maxCssBytes", policy.maxCssBytes, 1, 5_000_000);
  assertBoundedInteger("requestTimeoutMs", policy.requestTimeoutMs, 100, 120_000);
  assertBoundedInteger("minRequestIntervalMs", policy.minRequestIntervalMs, 0, 60_000);
  assertBoundedInteger("maxStylesheetsPerPage", policy.maxStylesheetsPerPage, 0, 100);
  if (policy.allowedPorts?.some((port) => !Number.isInteger(port) || port < 1 || port > 65_535)) {
    throw new DiscoverySecurityError("allowedPorts must contain valid TCP ports");
  }
}

function assertBoundedInteger(
  name: string,
  value: number | undefined,
  minimum: number,
  maximum: number,
): void {
  if (value !== undefined && (!Number.isInteger(value) || value < minimum || value > maximum)) {
    throw new DiscoverySecurityError(`${name} must be an integer from ${minimum} through ${maximum}`);
  }
}

export async function assertPublicDns(url: URL, resolver: DnsResolver): Promise<readonly string[]> {
  const addresses = await resolver.resolve(url.hostname);
  if (addresses.length === 0) {
    throw new DiscoverySecurityError("Hostname did not resolve");
  }
  if (addresses.some(isBlockedAddress)) {
    throw new DiscoverySecurityError("Hostname resolves to a non-public address");
  }
  return addresses;
}

export function isAllowedPath(pathname: string, allowlistedPaths: readonly string[]): boolean {
  return allowlistedPaths.some((allowed) => {
    const normalized = allowed.startsWith("/") ? allowed : `/${allowed}`;
    if (normalized === "/") return true;
    const prefix = normalized.endsWith("/") ? normalized : `${normalized}/`;
    return pathname === normalized || pathname.startsWith(prefix);
  });
}

export function sanitizeText(value: string, maxLength = 256): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLength);
}
