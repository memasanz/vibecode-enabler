import { describe, expect, it } from "vitest";

import { loadConfig, loadPolicy } from "./config.js";

describe("local configuration", () => {
  it("starts in credential-free mock mode by default", () => {
    expect(loadConfig({})).toEqual({
      mode: "mock",
      host: "127.0.0.1",
      port: 3001,
      repository: "example/platform-config",
      outputDirectory: "output/request-automation",
      policyPath: "examples/platform-policy.json",
      corsOrigin: "http://127.0.0.1:5173",
    });
  });

  it("resolves the repository policy from either supported working directory", async () => {
    const policy = await loadPolicy("examples/platform-policy.json");
    expect(policy.apiVersion).toBe("vibecode.platform/v1");
    expect(policy.kind).toBe("PlatformPolicy");
  });
});
