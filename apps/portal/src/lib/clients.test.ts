import type { Application } from "@vibecode/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RequestAutomationClient, createRequestId } from "./clients.js";

const application = {
  apiVersion: "vibecode.platform/v1",
  kind: "Application",
  metadata: {
    name: "safe-app",
    displayName: "Safe App",
    owner: { team: "Platform", contact: "platform@example.com" },
    costCenter: "cc-1000",
    dataClassification: "internal",
  },
  source: {
    repository: "https://github.com/example/safe-app",
    ref: "main",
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
  lifecycle: { stage: "active", reviewBy: "2026-10-30" },
} satisfies Application;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("request automation client", () => {
  it("generates a stable safe ID and sends the service envelope", async () => {
    const first = await createRequestId(application);
    const second = await createRequestId({
      ...application,
      metadata: { ...application.metadata },
    });
    expect(first).toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u);

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          requestId: first,
          correlationId: "correlation-1",
          repository: "example/platform-config",
          issueUrl: `/mock/artifacts/${first}/issue`,
          pullRequestUrl: `/mock/artifacts/${first}/pull-request`,
          branch: `vibecode/request-${first}`,
          configurationPath: `applications/safe-app/development/${first}.json`,
          mode: "mock",
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      ),
    );

    const result = await new RequestAutomationClient(
      "http://127.0.0.1:3001/submit",
    ).submit(application);

    const request = fetchMock.mock.calls[0];
    expect(request?.[0]).toBe("http://127.0.0.1:3001/submit");
    expect(JSON.parse(String(request?.[1]?.body))).toEqual({
      requestId: first,
      application,
      generatedFiles: [],
    });
    expect(result.issueUrl).toBe(
      `http://127.0.0.1:3001/mock/artifacts/${first}/issue`,
    );
  });
});
