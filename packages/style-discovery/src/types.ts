export interface DiscoveryRequest {
  sourceUrl: string;
  authorized: true;
  customerConfirmation: string;
  allowlistedPaths: string[];
  maxPages: number;
}

export interface DiscoveryPolicy {
  allowedPorts?: readonly number[];
  maxRedirects?: number;
  maxBodyBytes?: number;
  maxCssBytes?: number;
  requestTimeoutMs?: number;
  minRequestIntervalMs?: number;
  maxStylesheetsPerPage?: number;
  userAgent?: string;
}

export interface FetchRequest {
  headers: Readonly<Record<string, string>>;
  redirect: "manual";
  signal: AbortSignal;
  resolvedAddress: string;
}

export interface FetchResponse {
  status: number;
  headers: Readonly<Record<string, string | undefined>>;
  body: AsyncIterable<Uint8Array>;
}

export interface Fetcher {
  fetch(url: URL, request: FetchRequest): Promise<FetchResponse>;
}

export interface DnsResolver {
  resolve(hostname: string): Promise<readonly string[]>;
}

export interface DiscoveryDependencies {
  fetcher: Fetcher;
  dnsResolver: DnsResolver;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

export type TokenCategory =
  | "color"
  | "fontFamily"
  | "fontSize"
  | "fontWeight"
  | "lineHeight"
  | "spacing"
  | "radius"
  | "shadow";

export interface Provenance {
  sourceUrl: string;
  sourceType: "html" | "stylesheet";
  selector?: string;
  property: string;
}

export interface DesignToken {
  category: TokenCategory;
  value: string;
  occurrences: number;
  confidence: number;
  provenance: Provenance[];
}

export interface ComponentCue {
  component: "button" | "card" | "navigation";
  confidence: number;
  properties: Readonly<Record<string, string>>;
  provenance: Provenance[];
}

export interface DiscoveryReport {
  sourceOrigin: string;
  authorizationConfirmation: string;
  generatedAt: string;
  reviewStatus: "human_review_required";
  pagesVisited: string[];
  tokens: DesignToken[];
  componentCues: ComponentCue[];
  warnings: string[];
}
