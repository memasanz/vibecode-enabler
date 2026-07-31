#!/usr/bin/env node

import { readFile } from "node:fs/promises";

import { validatePolicy, type PolicyValidationResult } from "./index.js";

interface CliFailure {
  valid: false;
  errors: Array<{
    code: string;
    document: "application" | "platformPolicy";
    path: string;
    message: string;
  }>;
}

function inputFailure(
  code: string,
  document: "application" | "platformPolicy",
  message: string,
): CliFailure {
  return {
    valid: false,
    errors: [{ code, document, path: "/", message }],
  };
}

async function readJson(
  path: string,
  document: "application" | "platformPolicy",
): Promise<unknown> {
  let contents: string;
  try {
    contents = await readFile(path, "utf8");
  } catch {
    throw inputFailure("INPUT_READ_FAILED", document, "input file could not be read");
  }

  try {
    return JSON.parse(contents) as unknown;
  } catch {
    throw inputFailure("INPUT_JSON_INVALID", document, "input file is not valid JSON");
  }
}

async function main(args: string[]): Promise<number> {
  if (args.length !== 2) {
    const result = inputFailure(
      "USAGE",
      "application",
      "usage: vibecode-policy <application.json> <platform-policy.json>",
    );
    console.error(JSON.stringify(result));
    return 2;
  }

  try {
    const [application, policy] = await Promise.all([
      readJson(args[0]!, "application"),
      readJson(args[1]!, "platformPolicy"),
    ]);
    const result: PolicyValidationResult = validatePolicy(application, policy);
    console.log(JSON.stringify(result, null, 2));
    return result.valid ? 0 : 1;
  } catch (error) {
    const result =
      typeof error === "object" &&
      error !== null &&
      "valid" in error &&
      "errors" in error
        ? (error as CliFailure)
        : inputFailure("INTERNAL_ERROR", "application", "validation could not be completed");
    console.error(JSON.stringify(result));
    return 2;
  }
}

process.exitCode = await main(process.argv.slice(2));
