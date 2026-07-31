import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

import {
  formatValidationErrors,
  validateApplication,
  type Application,
  type PlatformPolicy,
} from "@vibecode/contracts";

import { loadConfig, loadPolicy } from "./config.js";
import { validateRequestId } from "./deterministic.js";
import { GitHubAutomation, createInstallationOctokit } from "./github.js";
import { MockAutomation } from "./mock.js";
import { validatePolicy } from "./policy.js";
import { startServer } from "./service.js";

export * from "./config.js";
export * from "./deterministic.js";
export * from "./github.js";
export * from "./mock.js";
export * from "./service.js";
export * from "./types.js";
export * from "./webhook.js";

async function submitFile(path: string): Promise<void> {
  const config = loadConfig();
  const policy = await loadPolicy(config.policyPath);
  const input = JSON.parse(await readFile(path, "utf8")) as unknown;
  if (input === null || typeof input !== "object") {
    throw new Error("Input must be a JSON object");
  }
  const record = input as Record<string, unknown>;
  validateRequestId(record.requestId);
  if (!validateApplication(record.application)) {
    throw new Error(
      formatValidationErrors(validateApplication.errors).join("; "),
    );
  }
  const application: Application = record.application;
  const policyValidation = validatePolicy(application, policy);
  if (!policyValidation.valid) {
    throw new Error(
      policyValidation.errors
        .map(({ code, path: issuePath, message }) => `${code} ${issuePath}: ${message}`)
        .join("; "),
    );
  }
  const policyResult = { allowed: true, errors: [] };
  const correlationId = process.env.CORRELATION_ID?.trim() || randomUUID();
  const automation =
    config.mode === "mock"
      ? new MockAutomation(config.outputDirectory, config.repository)
      : new GitHubAutomation(
          await createInstallationOctokit(config.github!),
          config.repository,
        );
  const result = await automation.submit(
    { requestId: record.requestId, application },
    policyResult,
    correlationId,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? "serve";
  if (command === "serve") {
    const config = loadConfig();
    const policy: PlatformPolicy = await loadPolicy(config.policyPath);
    await startServer(config, policy);
    return;
  }
  if (command === "submit" && process.argv[3]) {
    await submitFile(process.argv[3]);
    return;
  }
  throw new Error("Usage: request-automation [serve | submit <request.json>]");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Request automation failed");
    process.exitCode = 1;
  });
}
