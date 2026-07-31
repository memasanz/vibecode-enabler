import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";

import { coordinates, sha256, stableJson } from "./deterministic.js";
import { renderIssue, renderPullRequest } from "./render.js";
import type {
  AutomationRequest,
  AutomationResult,
  PolicyResult,
} from "./types.js";

async function atomicWrite(path: string, value: string): Promise<void> {
  const temporaryPath = `${path}.${process.pid}.tmp`;
  await writeFile(temporaryPath, value, { encoding: "utf8", mode: 0o600 });
  await rename(temporaryPath, path);
}

export class MockAutomation {
  readonly #outputDirectory: string;
  readonly #repository: string;

  public constructor(outputDirectory: string, repository: string) {
    this.#outputDirectory = resolve(outputDirectory);
    this.#repository = repository;
  }

  public async submit(
    request: AutomationRequest,
    policy: PolicyResult,
    correlationId: string,
  ): Promise<AutomationResult> {
    const target = coordinates(request.requestId, request.application);
    const configuration = stableJson(request.application);
    const configurationSha256 = sha256(configuration);
    const artifactId = `${request.requestId}-${sha256(request.requestId).slice(0, 8)}`;
    const directory = resolve(this.#outputDirectory, artifactId);
    const relativeDirectory = relative(this.#outputDirectory, directory);
    if (
      relativeDirectory.startsWith("..") ||
      isAbsolute(relativeDirectory) ||
      !relativeDirectory
    ) {
      throw new Error("Unsafe mock artifact path");
    }
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const issueUrl = `/mock/artifacts/${encodeURIComponent(request.requestId)}/issue`;
    const pullRequestUrl = `/mock/artifacts/${encodeURIComponent(request.requestId)}/pull-request`;
    const result: AutomationResult = {
      requestId: request.requestId,
      correlationId,
      repository: this.#repository,
      issueUrl,
      pullRequestUrl,
      branch: target.branch,
      configurationPath: target.configurationPath,
      configurationSha256,
      mode: "mock",
    };
    await atomicWrite(
      resolve(directory, "issue.md"),
      renderIssue(
        request.requestId,
        request.application,
        target,
        correlationId,
      ),
    );
    await atomicWrite(resolve(directory, "application.json"), configuration);
    for (const file of request.generatedFiles ?? []) {
      const path = resolve(directory, "generated-files", file.path);
      const relativePath = relative(directory, path);
      if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
        throw new Error("Unsafe generated file path");
      }
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await atomicWrite(path, file.content);
    }
    await atomicWrite(
      resolve(directory, "pull-request.md"),
      renderPullRequest(
        request.requestId,
        request.application,
        target,
        policy,
        issueUrl,
        correlationId,
        configurationSha256,
      ),
    );
    await atomicWrite(
      resolve(directory, "status.json"),
      stableJson({ ...result, updatedAt: new Date().toISOString() }),
    );
    return result;
  }

  public async status(requestId: string): Promise<unknown | undefined> {
    const artifactId = `${requestId}-${sha256(requestId).slice(0, 8)}`;
    try {
      return JSON.parse(
        await readFile(
          resolve(this.#outputDirectory, artifactId, "status.json"),
          "utf8",
        ),
      ) as unknown;
    } catch (error) {
      if (
        error !== null &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: unknown }).code === "ENOENT"
      ) {
        return undefined;
      }
      throw error;
    }
  }

  public async artifact(
    requestId: string,
    artifact: "application" | "issue" | "pull-request",
  ): Promise<string | undefined> {
    const artifactId = `${requestId}-${sha256(requestId).slice(0, 8)}`;
    const fileNames = {
      application: "application.json",
      issue: "issue.md",
      "pull-request": "pull-request.md",
    } as const;
    try {
      return await readFile(
        resolve(this.#outputDirectory, artifactId, fileNames[artifact]),
        "utf8",
      );
    } catch (error) {
      if (
        error !== null &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: unknown }).code === "ENOENT"
      ) {
        return undefined;
      }
      throw error;
    }
  }
}
