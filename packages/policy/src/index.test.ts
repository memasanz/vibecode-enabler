import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { validatePolicy, type ValidationIssue } from "./index.js";

async function example(name: string): Promise<Record<string, unknown>> {
  const contents = await readFile(
    new URL(`../../../examples/${name}`, import.meta.url),
    "utf8",
  );
  return JSON.parse(contents) as Record<string, unknown>;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function codes(errors: ValidationIssue[]): string[] {
  return errors.map(({ code }) => code);
}

describe("validatePolicy", () => {
  it.each([
    "app-private-appservice.json",
    "app-public-containerapps-readonly.json",
    "app-writeback.json",
  ])("accepts the governed example %s", async (name) => {
    const [application, policy] = await Promise.all([
      example(name),
      example("platform-policy.json"),
    ]);

    expect(validatePolicy(application, policy)).toEqual({ valid: true, errors: [] });
  });

  it("returns normalized schema errors without rejected values", async () => {
    const policy = await example("platform-policy.json");
    const application = await example("app-private-appservice.json");
    application["secret"] = "do-not-leak";

    const result = validatePolicy(application, policy);

    expect(result.valid).toBe(false);
    expect(result.errors[0]).toEqual({
      code: "APP_SCHEMA_ADDITIONALPROPERTIES",
      document: "application",
      path: "/",
      message: "contains an unsupported property",
    });
    expect(JSON.stringify(result.errors)).not.toContain("do-not-leak");
    expect(JSON.stringify(result.errors)).not.toContain("secret");
  });

  it("validates all policy allowlists", async () => {
    const policy = await example("platform-policy.json");
    const application = await example("app-private-appservice.json");
    Object.assign(application, {
      environment: "production",
      region: "centralus",
      resourceProfile: "large",
      sloProfile: "Critical",
      egressProfile: "open-web",
      approvals: {
        production: {
          id: "PLAT-1",
          approvedBy: "reviewer@example.com",
          approvedAt: "2026-07-30T10:00:00Z",
        },
      },
    });
    (application["hosting"] as { platform: string }).platform = "containerApps";
    (application["ingress"] as { mode: string }).mode = "controlledPublic";
    application["domain"] = "app.example.com";
    (application["approvals"] as Record<string, unknown>)["security"] = {
      id: "SEC-1",
      approvedBy: "reviewer@example.com",
      approvedAt: "2026-07-30T10:00:00Z",
    };

    const restrictedPolicy = clone(policy);
    const spec = restrictedPolicy["spec"] as Record<string, unknown>;
    spec["allowedHostingPlatforms"] = ["appService"];
    spec["allowedIngressModes"] = ["privateOnly"];
    spec["allowedEnvironments"] = ["development"];

    const result = validatePolicy(application, restrictedPolicy);

    expect(codes(result.errors)).toEqual(expect.arrayContaining([
      "HOSTING_NOT_ALLOWED",
      "INGRESS_NOT_ALLOWED",
      "ENVIRONMENT_NOT_ALLOWED",
      "REGION_NOT_ALLOWED",
      "PROFILE_NOT_ALLOWED",
      "SLO_NOT_ALLOWED",
      "EGRESS_NOT_ALLOWED",
    ]));
  });

  it("requires a service-specific profile implementation", async () => {
    const [application, policy] = await Promise.all([
      example("app-private-appservice.json"),
      example("platform-policy.json"),
    ]);
    delete (
      (policy["spec"] as { resourceProfiles: Array<Record<string, unknown>> })
        .resourceProfiles[0]!
    )["appService"];

    const result = validatePolicy(application, policy);

    expect(codes(result.errors)).toContain("PROFILE_UNAVAILABLE_FOR_HOSTING");
  });

  it("enforces Fabric allowlists and writeback governance", async () => {
    const [application, policy] = await Promise.all([
      example("app-writeback.json"),
      example("platform-policy.json"),
    ]);
    const fabric = (application["data"] as { fabric: Record<string, unknown> }).fabric;
    fabric["workspaceId"] = "33333333-3333-4333-8333-333333333333";
    fabric["databaseId"] = "44444444-4444-4444-8444-444444444444";

    const result = validatePolicy(application, policy);

    expect(codes(result.errors)).toEqual(expect.arrayContaining([
      "FABRIC_WORKSPACE_NOT_ALLOWED",
      "FABRIC_DATABASE_NOT_ALLOWED",
    ]));
  });

  it("enforces design-intelligence policy, authorization, limits, and review", async () => {
    const [application, policy] = await Promise.all([
      example("app-public-containerapps-readonly.json"),
      example("platform-policy.json"),
    ]);
    const design = (
      application["generation"] as { designIntelligence: Record<string, unknown> }
    ).designIntelligence;
    (design["authorization"] as Record<string, unknown>)["basis"] = "writtenPermission";
    delete (design["authorization"] as Record<string, unknown>)["evidenceReference"];
    (design["crawlScope"] as Record<string, unknown>)["maxPages"] = 30;
    (design["review"] as Record<string, unknown>)["status"] = "pending";
    delete (design["review"] as Record<string, unknown>)["reviewedBy"];
    delete (design["review"] as Record<string, unknown>)["reviewedAt"];
    ((policy["spec"] as Record<string, unknown>)["designIntelligence"] as Record<string, unknown>)["enabled"] = false;

    const result = validatePolicy(application, policy);

    expect(codes(result.errors)).toEqual(expect.arrayContaining([
      "DESIGN_INTELLIGENCE_DISABLED",
      "DESIGN_PAGE_LIMIT_EXCEEDED",
      "DESIGN_AUTHORIZATION_EVIDENCE_REQUIRED",
      "DESIGN_REVIEW_REQUIRED",
    ]));
  });

  it("rejects invalid controlled-public, writeback, and production documents at schema", async () => {
    const policy = await example("platform-policy.json");

    for (const name of [
      "invalid/public-ingress-lacking-domain.json",
      "invalid/writeback-lacking-approval.json",
    ]) {
      const result = validatePolicy(await example(name), policy);
      expect(result.valid).toBe(false);
      expect(codes(result.errors).some((code) => code.startsWith("APP_SCHEMA_"))).toBe(true);
    }

    const production = await example("app-writeback.json");
    delete (production["approvals"] as Record<string, unknown>)["production"];
    expect(validatePolicy(production, policy).valid).toBe(false);
  });
});
