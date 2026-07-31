import {
  formatValidationErrors,
  validateApplication,
  validatePlatformPolicy,
  type Application,
  type PlatformPolicy,
} from "@vibecode/contracts";
import type { GeneratedFile } from "@vibecode/ui-composer";

import { evaluateApplicationPolicy, type PolicyEvaluation } from "./application.js";

export interface PolicyClient {
  loadPolicy(): Promise<PlatformPolicy>;
  validate(application: Application, policy: PlatformPolicy): Promise<PolicyEvaluation>;
}

export class HttpPolicyClient implements PolicyClient {
  public constructor(
    private readonly endpoint =
      (import.meta.env.VITE_POLICY_API_URL as string | undefined) ??
      "http://127.0.0.1:3001/policy",
  ) {}

  public async loadPolicy(): Promise<PlatformPolicy> {
    const response = await fetch(this.endpoint, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Policy API returned ${response.status}.`);
    const policy: unknown = await response.json();
    if (!validatePlatformPolicy(policy)) {
      throw new Error(`Policy API returned an invalid policy: ${formatValidationErrors(validatePlatformPolicy.errors).join("; ")}`);
    }
    return policy;
  }

  public async validate(
    application: Application,
    policy: PlatformPolicy,
  ): Promise<PolicyEvaluation> {
    const response = await fetch(`${this.endpoint.replace(/\/$/u, "")}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ application, policyVersion: policy.metadata.version }),
    });
    if (!response.ok) throw new Error(`Policy validation API returned ${response.status}.`);
    const result = (await response.json()) as { allowed: boolean; errors: string[] };
    return { ...evaluateApplicationPolicy(application, policy), errors: result.errors };
  }
}

export interface AutomationResult {
  requestId: string;
  correlationId: string;
  repository: string;
  issueUrl: string;
  pullRequestUrl: string;
  branch: string;
  configurationPath: string;
  mode: "github" | "mock";
}

export class RequestAutomationClient {
  public constructor(
    private readonly endpoint =
      (import.meta.env.VITE_REQUEST_AUTOMATION_URL as string | undefined) ??
      "http://127.0.0.1:3001/submit",
  ) {}

  public async submit(
    application: Application,
    generatedFiles: readonly GeneratedFile[] = [],
  ): Promise<AutomationResult> {
    if (!validateApplication(application)) {
      throw new Error(`Submission contract is invalid: ${formatValidationErrors(validateApplication.errors).join("; ")}`);
    }
    const requestId = await createRequestId(application);
    const response = await fetch(this.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ requestId, application, generatedFiles }),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Request automation returned ${response.status}${detail ? `: ${detail}` : "."}`);
    }
    const result = (await response.json()) as AutomationResult;
    return {
      ...result,
      issueUrl: new URL(result.issueUrl, response.url || this.endpoint).href,
      pullRequestUrl: new URL(result.pullRequestUrl, response.url || this.endpoint).href,
    };
  }
}

export async function createRequestId(application: Application): Promise<string> {
  const canonical = JSON.stringify(sortValue(application));
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  const slug = application.metadata.name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/gu, "-")
    .replace(/^[._-]+|[._-]+$/gu, "")
    .slice(0, 40) || "application";
  return `${slug}-${hash}`;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, sortValue(child)]),
    );
  }
  return value;
}
