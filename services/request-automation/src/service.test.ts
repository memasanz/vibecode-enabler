import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Application } from "@vibecode/contracts";
import { afterEach, describe, expect, it } from "vitest";

import {
  HttpPolicyClient,
  RequestAutomationClient,
  createRequestId,
} from "../../../apps/portal/src/lib/clients.js";
import { loadPolicy, type ServiceConfig } from "./config.js";
import { createRequestHandler } from "./service.js";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((path) =>
      rm(path, { recursive: true, force: true }),
    ),
  );
});

describe("HTTP service", () => {
  it("supports health, policy, submit and mock status end to end", async () => {
    const outputDirectory = await mkdtemp(join(process.cwd(), "http-mock-output-"));
    directories.push(outputDirectory);
    const policy = await loadPolicy("examples/platform-policy.json");
    const config: ServiceConfig = {
      mode: "mock",
      host: "127.0.0.1",
      port: 3001,
      repository: "org/repo",
      outputDirectory,
      policyPath: "unused",
      corsOrigin: "http://127.0.0.1:3000",
    };
    const handler = await createRequestHandler(config, policy);
    const server = createServer((request, response) => {
      void handler(request, response);
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("Test server did not bind a TCP port");
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    try {
      const health = await fetch(`${baseUrl}/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: "ok", mode: "mock" });

      const application = JSON.parse(
        await readFile(
          fileURLToPath(
            new URL(
              "../../../examples/app-private-appservice.json",
              import.meta.url,
            ),
          ),
          "utf8",
        ),
      ) as Application;
      const policyValidation = await fetch(`${baseUrl}/policy/validate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          application,
          policyVersion: policy.metadata.version,
        }),
      });
      expect(policyValidation.status).toBe(200);
      expect(await policyValidation.json()).toEqual({
        allowed: true,
        errors: [],
      });

      const submit = await fetch(`${baseUrl}/submit`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-correlation-id": "frontend-test-1",
          origin: "http://127.0.0.1:3000",
        },
        body: JSON.stringify({ requestId: "REQ-HTTP-1", application }),
      });
      expect(submit.status).toBe(200);
      expect(submit.headers.get("x-correlation-id")).toBe("frontend-test-1");
      expect(submit.headers.get("access-control-allow-origin")).toBe(
        "http://127.0.0.1:3000",
      );
      const result = (await submit.json()) as {
        requestId: string;
        issueUrl: string;
        pullRequestUrl: string;
        mode: string;
      };
      expect(result).toMatchObject({
        requestId: "REQ-HTTP-1",
        mode: "mock",
      });
      expect(result.issueUrl).toBe("/mock/artifacts/REQ-HTTP-1/issue");
      expect(result.pullRequestUrl).toBe(
        "/mock/artifacts/REQ-HTTP-1/pull-request",
      );

      const unsafeGeneratedFile = await fetch(`${baseUrl}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          requestId: "REQ-HTTP-UNSAFE",
          application,
          generatedFiles: [{ path: "../workflow.yml", content: "unsafe" }],
        }),
      });
      expect(unsafeGeneratedFile.status).toBe(400);
      expect(await unsafeGeneratedFile.text()).toContain(
        "Generated file path is invalid or duplicated",
      );

      const status = await fetch(`${baseUrl}/mock/status/${result.requestId}`);
      expect(status.status).toBe(200);
      expect(await status.json()).toMatchObject({
        requestId: result.requestId,
        mode: "mock",
      });
      const issue = await fetch(new URL(result.issueUrl, baseUrl));
      expect(issue.status).toBe(200);
      expect(issue.headers.get("content-type")).toContain("text/markdown");
      expect(await issue.text()).toContain(result.requestId);

      const portalPolicy = await new HttpPolicyClient(`${baseUrl}/policy`).loadPolicy();
      expect(
        await new HttpPolicyClient(`${baseUrl}/policy`).validate(
          application,
          portalPolicy,
        ),
      ).toMatchObject({ errors: [] });
      const portalResult = await new RequestAutomationClient(
        `${baseUrl}/submit`,
      ).submit(application);
      expect(portalResult).toMatchObject({
        requestId: await createRequestId(application),
        repository: "org/repo",
        mode: "mock",
      });
      expect(portalResult.issueUrl).toMatch(
        new RegExp(`^${baseUrl}/mock/artifacts/.+/issue$`, "u"),
      );

      const preflight = await fetch(`${baseUrl}/submit`, {
        method: "OPTIONS",
        headers: { origin: "http://127.0.0.1:3000" },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get("access-control-allow-origin")).toBe(
        "http://127.0.0.1:3000",
      );
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});
