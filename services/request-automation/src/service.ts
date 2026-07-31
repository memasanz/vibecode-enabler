import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import {
  formatValidationErrors,
  validateApplication,
  type Application,
  type PlatformPolicy,
} from "@vibecode/contracts";

import type { ServiceConfig } from "./config.js";
import { validateRequestId } from "./deterministic.js";
import { GitHubAutomation, createInstallationOctokit } from "./github.js";
import { MockAutomation } from "./mock.js";
import { validatePolicy } from "./policy.js";
import type {
  AutomationRequest,
  AutomationResult,
  GeneratedApplicationFile,
  PolicyResult,
} from "./types.js";

const MAX_BODY_BYTES = 1_048_576;

interface Submitter {
  submit(
    request: AutomationRequest,
    policy: PolicyResult,
    correlationId: string,
  ): Promise<AutomationResult>;
}

class HttpError extends Error {
  public readonly statusCode: number;
  public readonly details: string[];

  public constructor(statusCode: number, message: string, details: string[] = []) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

function correlationId(request: IncomingMessage): string {
  const supplied = request.headers["x-correlation-id"];
  if (
    typeof supplied === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(supplied)
  ) {
    return supplied;
  }
  return randomUUID();
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, "Request body is too large");
    }
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
}

function parseAutomationRequest(value: unknown): AutomationRequest {
  if (value === null || typeof value !== "object") {
    throw new HttpError(400, "Request body must be an object");
  }
  const body = value as Record<string, unknown>;
  try {
    validateRequestId(body.requestId);
  } catch (error) {
    throw new HttpError(
      400,
      error instanceof Error ? error.message : "Invalid requestId",
    );
  }
  if (!validateApplication(body.application)) {
    throw new HttpError(
      400,
      "Application request failed schema validation",
      formatValidationErrors(validateApplication.errors),
    );
  }
  return {
    requestId: body.requestId,
    application: body.application,
    generatedFiles: parseGeneratedFiles(body.generatedFiles),
  };
}

function parseGeneratedFiles(value: unknown): GeneratedApplicationFile[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) {
    throw new HttpError(400, "generatedFiles must contain at most 20 files");
  }
  const paths = new Set<string>();
  return value.map((item) => {
    if (item === null || typeof item !== "object") {
      throw new HttpError(400, "Each generated file must be an object");
    }
    const file = item as Record<string, unknown>;
    if (
      typeof file.path !== "string"
      || !/^src\/generated\/[A-Za-z0-9._/-]+\.(json|tsx)$/u.test(file.path)
      || file.path.includes("..")
      || file.path.includes("//")
      || paths.has(file.path)
    ) {
      throw new HttpError(400, "Generated file path is invalid or duplicated");
    }
    if (
      typeof file.content !== "string"
      || file.content.length > 262_144
      || file.content.includes("\0")
    ) {
      throw new HttpError(400, "Generated file content is invalid or too large");
    }
    paths.add(file.path);
    return { path: file.path, content: file.content };
  });
}

function evaluatePolicy(
  request: AutomationRequest,
  policy: PlatformPolicy,
): PolicyResult {
  const result = validatePolicy(request.application, policy);
  return {
    allowed: result.valid,
    errors: result.errors.map(
      ({ code, path, message }) => `${code} ${path}: ${message}`,
    ),
  };
}

function parsePolicyValidation(
  value: unknown,
  policy: PlatformPolicy,
): Application {
  if (value === null || typeof value !== "object") {
    throw new HttpError(400, "Request body must be an object");
  }
  const body = value as Record<string, unknown>;
  if (
    body.policyVersion !== undefined &&
    body.policyVersion !== policy.metadata.version
  ) {
    throw new HttpError(409, "Platform policy version has changed");
  }
  if (!validateApplication(body.application)) {
    throw new HttpError(
      400,
      "Application request failed schema validation",
      formatValidationErrors(validateApplication.errors),
    );
  }
  return body.application;
}

function json(
  response: ServerResponse,
  statusCode: number,
  value: unknown,
  requestCorrelationId: string,
  corsOrigin?: string,
): void {
  const body = JSON.stringify(value);
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-correlation-id": requestCorrelationId,
    ...(corsOrigin ? { "access-control-allow-origin": corsOrigin, vary: "origin" } : {}),
  });
  response.end(body);
}

function text(
  response: ServerResponse,
  statusCode: number,
  value: string,
  contentType: string,
  requestCorrelationId: string,
  corsOrigin?: string,
): void {
  response.writeHead(statusCode, {
    "content-type": contentType,
    "content-length": Buffer.byteLength(value),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-correlation-id": requestCorrelationId,
    ...(corsOrigin ? { "access-control-allow-origin": corsOrigin, vary: "origin" } : {}),
  });
  response.end(value);
}

export async function createRequestHandler(
  config: ServiceConfig,
  policy: PlatformPolicy,
  submitterOverride?: Submitter,
): Promise<(request: IncomingMessage, response: ServerResponse) => Promise<void>> {
  const operations = new Map<string, Promise<unknown>>();
  const serialize = async <T>(key: string, operation: () => Promise<T>): Promise<T> => {
    const previous = operations.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(operation);
    operations.set(key, next);
    void next
      .finally(() => {
        if (operations.get(key) === next) {
          operations.delete(key);
        }
      })
      .catch(() => undefined);
    return next;
  };
  let mockAutomation: MockAutomation | undefined;
  let submitter = submitterOverride;
  if (!submitter) {
    if (config.mode === "mock") {
      mockAutomation = new MockAutomation(config.outputDirectory, config.repository);
      submitter = mockAutomation;
    } else {
      if (!config.github) {
        throw new Error("GitHub configuration is missing");
      }
      const octokit = await createInstallationOctokit(config.github);
      submitter = new GitHubAutomation(octokit, config.repository);
    }
  }

  return async (request, response) => {
    const requestCorrelationId = correlationId(request);
    try {
      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
      if (request.method === "OPTIONS" && config.corsOrigin) {
        response.writeHead(204, {
          "access-control-allow-origin": config.corsOrigin,
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type, x-correlation-id",
          "access-control-max-age": "600",
          vary: "origin",
        });
        response.end();
        return;
      }
      if (request.method === "GET" && url.pathname === "/health") {
        json(
          response,
          200,
          { status: "ok", mode: config.mode },
          requestCorrelationId,
          config.corsOrigin,
        );
        return;
      }
      if (request.method === "GET" && url.pathname === "/policy") {
        json(response, 200, policy, requestCorrelationId, config.corsOrigin);
        return;
      }
      if (request.method === "POST" && url.pathname === "/policy/validate") {
        const application = parsePolicyValidation(
          await readJson(request),
          policy,
        );
        const automationRequest: AutomationRequest = {
          requestId: "policy-validation",
          application,
        };
        json(
          response,
          200,
          evaluatePolicy(automationRequest, policy),
          requestCorrelationId,
          config.corsOrigin,
        );
        return;
      }
      if (request.method === "POST" && url.pathname === "/submit") {
        const automationRequest = parseAutomationRequest(await readJson(request));
        const policyResult = evaluatePolicy(automationRequest, policy);
        if (!policyResult.allowed) {
          throw new HttpError(
            422,
            "Application request is denied by platform policy",
            policyResult.errors,
          );
        }
        const result = await serialize(
          `${automationRequest.requestId}\0${automationRequest.application.environment}`,
          () =>
            submitter.submit(
              automationRequest,
              policyResult,
              requestCorrelationId,
            ),
        );
        json(response, 200, result, requestCorrelationId, config.corsOrigin);
        return;
      }
      const statusMatch = /^\/mock\/status\/([^/]+)$/u.exec(url.pathname);
      if (
        request.method === "GET" &&
        statusMatch &&
        config.mode === "mock" &&
        mockAutomation
      ) {
        const encodedRequestId = statusMatch[1];
        if (encodedRequestId === undefined) {
          throw new HttpError(400, "Missing requestId");
        }
        const requestId = decodeURIComponent(encodedRequestId);
        try {
          validateRequestId(requestId);
        } catch {
          throw new HttpError(400, "Invalid requestId");
        }
        const status = await mockAutomation.status(requestId);
        if (status === undefined) {
          throw new HttpError(404, "Mock artifact was not found");
        }
        json(response, 200, status, requestCorrelationId, config.corsOrigin);
        return;
      }
      const artifactMatch =
        /^\/mock\/artifacts\/([^/]+)\/(application|issue|pull-request)$/u.exec(
          url.pathname,
        );
      if (
        request.method === "GET" &&
        artifactMatch &&
        config.mode === "mock" &&
        mockAutomation
      ) {
        const encodedRequestId = artifactMatch[1];
        const artifact = artifactMatch[2];
        if (
          encodedRequestId === undefined ||
          (artifact !== "application" &&
            artifact !== "issue" &&
            artifact !== "pull-request")
        ) {
          throw new HttpError(400, "Invalid mock artifact request");
        }
        const requestId = decodeURIComponent(encodedRequestId);
        try {
          validateRequestId(requestId);
        } catch {
          throw new HttpError(400, "Invalid requestId");
        }
        const body = await mockAutomation.artifact(requestId, artifact);
        if (body === undefined) {
          throw new HttpError(404, "Mock artifact was not found");
        }
        text(
          response,
          200,
          body,
          artifact === "application"
            ? "application/json; charset=utf-8"
            : "text/markdown; charset=utf-8",
          requestCorrelationId,
          config.corsOrigin,
        );
        return;
      }
      throw new HttpError(404, "Endpoint not found");
    } catch (error) {
      const httpError =
        error instanceof HttpError
          ? error
          : new HttpError(500, "Request automation failed");
      if (!(error instanceof HttpError)) {
        console.error(`[${requestCorrelationId}] request failed`, error);
      }
      json(
        response,
        httpError.statusCode,
        {
          error: httpError.message,
          details: httpError.details,
          correlationId: requestCorrelationId,
        },
        requestCorrelationId,
        config.corsOrigin,
      );
    }
  };
}

export async function startServer(
  config: ServiceConfig,
  policy: PlatformPolicy,
): Promise<void> {
  const handler = await createRequestHandler(config, policy);
  const server = createServer((request, response) => {
    void handler(request, response);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, resolve);
  });
  console.log(
    `request-automation listening on http://${config.host}:${config.port} (${config.mode})`,
  );
}
