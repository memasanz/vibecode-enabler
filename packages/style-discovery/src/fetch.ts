import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

import { assertPublicDns, DiscoverySecurityError, parseAndValidateUrl } from "./security.js";
import type {
  DiscoveryDependencies,
  DiscoveryPolicy,
  DnsResolver,
  Fetcher,
  FetchResponse,
} from "./types.js";

export const nodeDnsResolver: DnsResolver = {
  async resolve(hostname) {
    return (await lookup(hostname, { all: true, verbatim: true })).map(({ address }) => address);
  },
};

export const nodeFetcher: Fetcher = {
  fetch(url, request) {
    return new Promise((resolve, reject) => {
      const outbound = httpsRequest(url, {
        method: "GET",
        headers: request.headers,
        signal: request.signal,
        lookup: (_hostname, _options, callback) => {
          const family = isIP(request.resolvedAddress);
          callback(null, request.resolvedAddress, family);
        },
      });
      outbound.once("response", (response) => {
        resolve({
          status: response.statusCode ?? 0,
          headers: Object.fromEntries(
            Object.entries(response.headers).map(([name, value]) => [
              name,
              Array.isArray(value) ? value.join(", ") : value,
            ]),
          ),
          body: response,
        });
      });
      outbound.once("error", reject);
      outbound.end();
    });
  },
};

export interface SafeFetchResult {
  url: URL;
  contentType: string;
  text: string;
}

export class SafeHttpClient {
  readonly #deps: DiscoveryDependencies;
  readonly #policy: Required<
    Pick<
      DiscoveryPolicy,
      | "maxRedirects"
      | "maxBodyBytes"
      | "maxCssBytes"
      | "requestTimeoutMs"
      | "minRequestIntervalMs"
      | "userAgent"
    >
  > &
    DiscoveryPolicy;
  #lastRequestAt: number | undefined;

  constructor(deps: DiscoveryDependencies, policy: DiscoveryPolicy = {}) {
    this.#deps = deps;
    this.#policy = {
      ...policy,
      maxRedirects: policy.maxRedirects ?? 4,
      maxBodyBytes: policy.maxBodyBytes ?? 1_000_000,
      maxCssBytes: policy.maxCssBytes ?? 500_000,
      requestTimeoutMs: policy.requestTimeoutMs ?? 10_000,
      minRequestIntervalMs: policy.minRequestIntervalMs ?? 200,
      userAgent: policy.userAgent ?? "VibecodeStyleDiscovery/0.1 (+authorized-customer-review)",
    };
  }

  async get(
    input: string | URL,
    expected: "html" | "css" | "robots",
    allowedOrigin?: string,
  ): Promise<SafeFetchResult> {
    let url = parseAndValidateUrl(input.toString(), this.#policy);
    for (let redirectCount = 0; ; redirectCount += 1) {
      if (redirectCount > this.#policy.maxRedirects) {
        throw new DiscoverySecurityError("Redirect limit exceeded");
      }
      if (allowedOrigin !== undefined && url.origin !== allowedOrigin) {
        throw new DiscoverySecurityError("Cross-origin redirects are not allowed");
      }
      const addresses = await assertPublicDns(url, this.#deps.dnsResolver);
      await this.#rateLimit();
      const pending = await this.#request(url, addresses[0] ?? "");
      const response = pending.response;
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers["location"];
        pending.finish();
        if (location === undefined) throw new DiscoverySecurityError("Redirect lacks Location");
        url = parseAndValidateUrl(new URL(location, url).toString(), this.#policy);
        continue;
      }
      if (response.status < 200 || response.status >= 300) {
        pending.finish();
        throw new DiscoverySecurityError(`Unexpected HTTP status ${response.status}`);
      }
      const contentType = (response.headers["content-type"] ?? "").toLowerCase();
      if (!isExpectedContentType(contentType, expected)) {
        pending.finish();
        throw new DiscoverySecurityError(`Unexpected content type: ${contentType || "missing"}`);
      }
      const contentLength = Number(response.headers["content-length"] ?? "0");
      const limit = expected === "css" ? this.#policy.maxCssBytes : this.#policy.maxBodyBytes;
      if (Number.isFinite(contentLength) && contentLength > limit) {
        pending.finish();
        throw new DiscoverySecurityError("Response exceeds size limit");
      }
      try {
        return { url, contentType, text: await readBounded(response.body, limit) };
      } finally {
        pending.finish();
      }
    }
  }

  async #request(
    url: URL,
    resolvedAddress: string,
  ): Promise<{ response: FetchResponse; finish: () => void }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#policy.requestTimeoutMs);
    try {
      const response = await this.#deps.fetcher.fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        resolvedAddress,
        headers: {
          accept: "text/html,text/css;q=0.9,text/plain;q=0.5",
          "user-agent": this.#policy.userAgent,
        },
      });
      return {
        response,
        finish() {
          clearTimeout(timer);
          controller.abort();
        },
      };
    } catch (error) {
      clearTimeout(timer);
      throw error;
    }
  }

  async #rateLimit(): Promise<void> {
    const now = this.#deps.now?.() ?? Date.now();
    const wait =
      this.#lastRequestAt === undefined
        ? 0
        : this.#lastRequestAt + this.#policy.minRequestIntervalMs - now;
    if (wait > 0) {
      await (this.#deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))))(wait);
    }
    this.#lastRequestAt = this.#deps.now?.() ?? Date.now();
  }
}

function isExpectedContentType(contentType: string, expected: "html" | "css" | "robots"): boolean {
  if (expected === "html") return contentType.startsWith("text/html");
  if (expected === "css") return contentType.startsWith("text/css");
  return contentType.startsWith("text/plain");
}

async function readBounded(body: AsyncIterable<Uint8Array>, limit: number): Promise<string> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  for await (const chunk of body) {
    length += chunk.byteLength;
    if (length > limit) throw new DiscoverySecurityError("Response exceeds size limit");
    chunks.push(chunk);
  }
  const merged = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}
