import { describe, expect, it } from "vitest";
import type { PlatformPolicy } from "@vibecode/contracts";

import { examplePolicy } from "../data/example-policy.js";
import {
  buildApplication,
  createInitialForm,
  evaluateApplicationPolicy,
  validateContract,
} from "./application.js";

const validBase = () => ({
  ...createInitialForm(),
  name: "inventory-viewer",
  displayName: "Inventory viewer",
  description: "Shows approved inventory information.",
  ownerTeam: "Supply Chain",
  ownerContact: "supply-chain@example.com",
  costCenter: "cc-2048",
  repository: "https://github.com/example/inventory-viewer",
});

describe("application form mapping", () => {
  it("builds a valid least-privilege application contract", () => {
    const application = buildApplication(validBase());

    expect(validateContract(application)).toEqual([]);
    expect(application.data).toEqual({ mode: "none" });
    expect(application.ingress).toEqual({ mode: "privateOnly" });
  });

  it("includes governed visualization guarantees", () => {
    const application = buildApplication({
      ...validBase(),
      visualizationTemplates: ["kpiRevenue", "chartAdjacentTable"],
    });

    expect(application.generation?.visualization).toMatchObject({
      engine: "apacheECharts",
      responsive: true,
      ariaLabels: true,
      accessibleDataTables: true,
    });
    expect(validateContract(application)).toEqual([]);
  });

  it("includes Fabric app deployment configuration", () => {
    const application = buildApplication({
      ...validBase(),
      fabricApplicationMode: "extensibilityToolkit",
      fabricManifestPackage: "Vibecode.DataWorkspace.1.0.0.nupkg",
    });

    expect(application.dataAgentWorkspace?.fabricApplication).toEqual({
      mode: "extensibilityToolkit",
      manifestPackage: "Vibecode.DataWorkspace.1.0.0.nupkg",
      hostedByApplication: true,
      developerModeRequired: true,
      tenantDeveloperSettingsRequired: true,
      fabricAdminPublicationRequired: true,
    });
    expect(validateContract(application)).toEqual([]);
  });

  it("lets repository policy block a Fabric application mode", () => {
    const application = buildApplication({
      ...validBase(),
      fabricApplicationMode: "extensibilityToolkit",
    });
    const policy = {
      ...examplePolicy,
      spec: {
        ...examplePolicy.spec,
        dataAgentWorkspace: {
          ...examplePolicy.spec.dataAgentWorkspace,
          allowedFabricApplicationModes: ["fabricIqDataAgent"],
        },
      },
    } satisfies PlatformPolicy;

    expect(evaluateApplicationPolicy(application, policy).errors).toContain(
      `Fabric application mode “extensibilityToolkit” is not allowed by ${policy.metadata.name}.`,
    );
  });

  it("surfaces contract and policy failures for incomplete writeback", () => {
    const application = buildApplication({
      ...validBase(),
      dataMode: "writeBack",
      workspaceId: "33333333-3333-4333-8333-333333333333",
      databaseId: "44444444-4444-4444-8444-444444444444",
      approvedObjects: "sales.Orders",
    });
    const evaluation = evaluateApplicationPolicy(application, examplePolicy);

    expect(validateContract(application).length).toBeGreaterThan(0);
    expect(evaluation.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Fabric workspace"),
        expect.stringContaining("Fabric database"),
      ]),
    );
    expect(evaluation.requiredApprovals).toContain("Fabric data owner");
  });
});
