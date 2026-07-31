import { createHash } from "node:crypto";

import type { Application } from "@vibecode/contracts";

import type { RequestCoordinates } from "./types.js";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

export function validateRequestId(requestId: unknown): asserts requestId is string {
  if (typeof requestId !== "string" || !REQUEST_ID_PATTERN.test(requestId)) {
    throw new Error(
      "requestId must be 1-64 characters using only letters, numbers, '.', '_' or '-'",
    );
  }
}

function slug(value: string, maxLength: number): string {
  const normalized = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/gu, "-")
    .replace(/^[._-]+|[._-]+$/gu, "")
    .slice(0, maxLength);
  if (!normalized || normalized === "." || normalized === "..") {
    throw new Error("A safe application identity could not be derived");
  }
  return normalized;
}

function titleValue(value: string, maxLength: number): string {
  const normalized = value
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, maxLength);
  return normalized || "Application";
}

export function stableJson(value: unknown): string {
  function sort(current: unknown): unknown {
    if (Array.isArray(current)) {
      return current.map(sort);
    }
    if (current !== null && typeof current === "object") {
      return Object.fromEntries(
        Object.entries(current)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, child]) => [key, sort(child)]),
      );
    }
    return current;
  }
  return `${JSON.stringify(sort(value), null, 2)}\n`;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function coordinates(
  requestId: string,
  application: Application,
): RequestCoordinates {
  validateRequestId(requestId);
  const requestSlug = slug(requestId, 40);
  const appSlug = slug(application.metadata.name, 40);
  const identityHash = sha256(
    `${requestId}\0${application.metadata.name}\0${application.environment}`,
  ).slice(0, 12);
  const shortId = sha256(requestId).slice(0, 8);
  const identity = `${appSlug}/${application.environment}`;

  return {
    branch: `vibecode/request-${requestSlug}-${identityHash}`,
    configurationPath: `applications/${appSlug}/${application.environment}/${requestSlug}.json`,
    commitMessage: `chore(vibecode): sync ${identity} [${shortId}]`,
    issueTitle: `[VibeCode ${requestId}] ${titleValue(application.metadata.displayName, 120)}`,
    pullRequestTitle: `[VibeCode ${requestId}] Configure ${identity}`,
    marker: `<!-- vibecode-request:${requestId} -->`,
  };
}
