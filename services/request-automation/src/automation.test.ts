import { createHmac } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import type { Application } from "@vibecode/contracts";
import { afterEach, describe, expect, it } from "vitest";

import { coordinates, sha256, stableJson } from "./deterministic.js";
import { GitHubAutomation, type OctokitLike } from "./github.js";
import { MockAutomation } from "./mock.js";
import { verifyWebhookSignature } from "./webhook.js";

const application: Application = {
  apiVersion: "vibecode.platform/v1",
  kind: "Application",
  metadata: {
    name: "claims-assistant",
    displayName: "Claims Assistant",
    owner: {
      team: "Claims Engineering",
      contact: "claims@example.com",
    },
    costCenter: "cc-1042",
    dataClassification: "internal",
  },
  source: {
    repository: "https://github.com/example/claims-assistant",
    ref: "refs/heads/main",
    build: { strategy: "source", runtime: "node" },
  },
  hosting: { platform: "appService" },
  ingress: { mode: "privateOnly" },
  data: { mode: "none" },
  environment: "development",
  region: "eastus2",
  resourceProfile: "small",
  sloProfile: "Sandbox",
  egressProfile: "restricted-web",
  lifecycle: {
    stage: "active",
    reviewBy: "2026-10-30",
  },
};

class FakeOctokit implements OctokitLike {
  public readonly calls: Array<{
    route: string;
    parameters: Record<string, unknown>;
  }> = [];
  #issue: Record<string, unknown> | undefined;
  #branchExists = false;
  #content: string | undefined;
  #pullRequest: Record<string, unknown> | undefined;

  public async request(
    route: string,
    parameters: Record<string, unknown>,
  ): Promise<{ data: unknown }> {
    this.calls.push({ route, parameters });
    switch (route) {
      case "GET /repos/{owner}/{repo}":
        return { data: { default_branch: "main" } };
      case "GET /repos/{owner}/{repo}/git/ref/{ref}":
        if (parameters.ref === "heads/main") {
          return { data: { object: { sha: "base-sha" } } };
        }
        if (!this.#branchExists) {
          throw Object.assign(new Error("not found"), { status: 404 });
        }
        return { data: { object: { sha: "branch-sha" } } };
      case "GET /repos/{owner}/{repo}/issues":
        return { data: this.#issue ? [this.#issue] : [] };
      case "POST /repos/{owner}/{repo}/issues":
        this.#issue = {
          number: 12,
          html_url: "https://github.test/org/repo/issues/12",
          body: parameters.body,
        };
        return { data: this.#issue };
      case "PATCH /repos/{owner}/{repo}/issues/{issue_number}":
        this.#issue = { ...this.#issue, ...parameters };
        return { data: this.#issue };
      case "POST /repos/{owner}/{repo}/git/refs":
        this.#branchExists = true;
        return { data: {} };
      case "GET /repos/{owner}/{repo}/contents/{path}":
        if (this.#content === undefined) {
          throw Object.assign(new Error("not found"), { status: 404 });
        }
        return {
          data: {
            sha: "content-sha",
            content: Buffer.from(this.#content).toString("base64"),
          },
        };
      case "PUT /repos/{owner}/{repo}/contents/{path}":
        this.#content = Buffer.from(String(parameters.content), "base64").toString(
          "utf8",
        );
        return { data: {} };
      case "GET /repos/{owner}/{repo}/pulls":
        return { data: this.#pullRequest ? [this.#pullRequest] : [] };
      case "POST /repos/{owner}/{repo}/pulls":
        this.#pullRequest = {
          number: 34,
          html_url: "https://github.test/org/repo/pull/34",
        };
        return { data: this.#pullRequest };
      case "PATCH /repos/{owner}/{repo}/pulls/{pull_number}":
        this.#pullRequest = { ...this.#pullRequest, ...parameters };
        return { data: this.#pullRequest };
      default:
        throw new Error(`Unexpected route: ${route}`);
    }
  }
}

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) =>
      rm(path, { recursive: true, force: true }),
    ),
  );
});

describe("deterministic automation", () => {
  it("derives stable and safe Git coordinates", () => {
    const first = coordinates("REQ-123", application);
    const second = coordinates("REQ-123", application);
    expect(first).toEqual(second);
    expect(first.branch).toMatch(
      /^vibecode\/request-req-123-[0-9a-f]{12}$/u,
    );
    expect(first.configurationPath).toBe(
      "applications/claims-assistant/development/req-123.json",
    );
    expect(() => coordinates("../unsafe", application)).toThrow();
  });

  it("creates once and updates the same issue, branch and PR", async () => {
    const octokit = new FakeOctokit();
    const automation = new GitHubAutomation(octokit, "org/repo");
    const request = { requestId: "REQ-123", application };

    const first = await automation.submit(
      request,
      { allowed: true, errors: [] },
      "correlation-1",
    );
    const second = await automation.submit(
      request,
      { allowed: true, errors: [] },
      "correlation-2",
    );

    expect(second.branch).toBe(first.branch);
    expect(second.issueUrl).toBe(first.issueUrl);
    expect(second.pullRequestUrl).toBe(first.pullRequestUrl);
    const count = (route: string) =>
      octokit.calls.filter((call) => call.route === route).length;
    expect(count("POST /repos/{owner}/{repo}/issues")).toBe(1);
    expect(count("POST /repos/{owner}/{repo}/git/refs")).toBe(1);
    expect(count("PUT /repos/{owner}/{repo}/contents/{path}")).toBe(1);
    expect(count("POST /repos/{owner}/{repo}/pulls")).toBe(1);
    expect(count("PATCH /repos/{owner}/{repo}/issues/{issue_number}")).toBe(1);
    expect(count("PATCH /repos/{owner}/{repo}/pulls/{pull_number}")).toBe(1);
    expect(octokit.calls.some(({ parameters }) => parameters.force === true)).toBe(
      false,
    );
  });

  it("writes complete local artifacts without GitHub credentials", async () => {
    const directory = await mkdtemp(join(process.cwd(), "mock-output-"));
    temporaryDirectories.push(directory);
    const automation = new MockAutomation(directory, "org/repo");
    const result = await automation.submit(
      {
        requestId: "REQ-123",
        application,
        generatedFiles: [{
          path: "src/generated/data-workspace/Dashboard.tsx",
          content: "export function Dashboard() { return null; }\n",
        }],
      },
      { allowed: true, errors: [] },
      "correlation-1",
    );

    expect(result.issueUrl).toBe("/mock/artifacts/REQ-123/issue");
    const artifactDirectory = join(
      directory,
      `REQ-123-${sha256("REQ-123").slice(0, 8)}`,
    );
    expect(await readFile(join(artifactDirectory, "application.json"), "utf8")).toBe(
      stableJson(application),
    );
    expect(
      await readFile(
        join(
          artifactDirectory,
          "generated-files",
          "src",
          "generated",
          "data-workspace",
          "Dashboard.tsx",
        ),
        "utf8",
      ),
    ).toContain("export function Dashboard");
    expect(await automation.status("REQ-123")).toMatchObject({
      requestId: "REQ-123",
      mode: "mock",
    });
  });
});

describe("webhook verification", () => {
  it("checks the raw body using HMAC SHA-256", () => {
    const body = Buffer.from('{"action":"opened"}');
    const signature = `sha256=${createHmac("sha256", "secret")
      .update(body)
      .digest("hex")}`;
    expect(verifyWebhookSignature(body, signature, "secret")).toBe(true);
    expect(verifyWebhookSignature(body, signature, "different")).toBe(false);
    expect(verifyWebhookSignature(body, undefined, "secret")).toBe(false);
  });
});
