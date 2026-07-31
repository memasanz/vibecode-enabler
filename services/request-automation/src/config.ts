import { access, readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  formatValidationErrors,
  validatePlatformPolicy,
  type PlatformPolicy,
} from "@vibecode/contracts";

export interface ServiceConfig {
  mode: "github" | "mock";
  host: string;
  port: number;
  repository: string;
  outputDirectory: string;
  policyPath: string;
  corsOrigin?: string;
  github?: {
    appId: string;
    privateKey: string;
    installationId: number;
  };
}

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(`${key} is required`);
  }
  return value;
}

function repository(value: string): string {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(value)) {
    throw new Error("GITHUB_REPOSITORY must be exactly 'owner/repository'");
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServiceConfig {
  const mode = env.AUTOMATION_MODE?.trim().toLowerCase() ?? "mock";
  if (mode !== "github" && mode !== "mock") {
    throw new Error("AUTOMATION_MODE must be 'github' or 'mock'");
  }
  const port = Number(env.PORT ?? "3001");
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer from 1 through 65535");
  }
  const corsOrigin = env.CORS_ORIGIN?.trim();
  const common: Omit<ServiceConfig, "github"> = {
    mode,
    host: env.HOST?.trim() || "127.0.0.1",
    port,
    repository: repository(env.GITHUB_REPOSITORY?.trim() || "example/platform-config"),
    outputDirectory: env.MOCK_OUTPUT_DIR?.trim() || "output/request-automation",
    policyPath: env.PLATFORM_POLICY_PATH?.trim() || "examples/platform-policy.json",
    corsOrigin: corsOrigin || "http://127.0.0.1:5173",
  };
  if (mode === "mock") {
    return common;
  }
  const installationId = Number(required(env, "GITHUB_INSTALLATION_ID"));
  if (!Number.isSafeInteger(installationId) || installationId <= 0) {
    throw new Error("GITHUB_INSTALLATION_ID must be a positive integer");
  }
  return {
    ...common,
    github: {
      appId: required(env, "GITHUB_APP_ID"),
      privateKey: required(env, "GITHUB_PRIVATE_KEY").replace(/\\n/gu, "\n"),
      installationId,
    },
  };
}

export async function loadPolicy(path: string): Promise<PlatformPolicy> {
  const policyPath = await resolvePolicyPath(path);
  const parsed: unknown = JSON.parse(await readFile(policyPath, "utf8"));
  if (!validatePlatformPolicy(parsed)) {
    throw new Error(
      `Invalid platform policy: ${formatValidationErrors(validatePlatformPolicy.errors).join("; ")}`,
    );
  }
  return parsed;
}

async function resolvePolicyPath(path: string): Promise<string> {
  if (isAbsolute(path)) {
    return path;
  }

  const packageRoot = fileURLToPath(new URL("..", import.meta.url));
  const repositoryRoot = resolve(packageRoot, "..", "..");
  const candidates = [
    resolve(process.cwd(), path),
    resolve(packageRoot, path),
    resolve(repositoryRoot, path),
  ];

  for (const candidate of new Set(candidates)) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the same explicit relative path from the next supported base.
    }
  }

  return candidates[0]!;
}
