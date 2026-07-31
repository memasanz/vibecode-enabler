import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import {
  type AnalysisPlan,
  type ApprovedReactFrontendArtifact,
  type ConversationSession,
  type DatasetProfile,
  type FrontendProposal,
  type VisualizationProposal,
  validateApplication,
  validatePlatformPolicy,
} from "./index.js";

async function readJson(relativePath: string): Promise<unknown> {
  const contents = await readFile(new URL(relativePath, import.meta.url), "utf8");
  return JSON.parse(contents);
}

describe("application schema", () => {
  it.each([
    "app-public-containerapps-readonly.json",
    "app-private-appservice.json",
    "app-writeback.json",
    "app-data-agent-workspace.json",
  ])("accepts %s", async (name) => {
    const application = await readJson(`../../../examples/${name}`);

    expect(validateApplication(application), validateApplication.errors?.[0]?.message).toBe(
      true,
    );
  });

  it.each([
    "writeback-lacking-approval.json",
    "public-ingress-lacking-domain.json",
    "forbidden-platform.json",
    "design-intelligence-unconfirmed.json",
    "data-agent-unsafe-prompt-controls.json",
  ])("rejects invalid/%s", async (name) => {
    const application = await readJson(`../../../examples/invalid/${name}`);

    expect(validateApplication(application)).toBe(false);
  });

  it("requires Fabric Embed delegated permissions", async () => {
    const application = await readJson(
      "../../../examples/app-data-agent-workspace.json",
    ) as Record<string, unknown>;
    const workspace = application["dataAgentWorkspace"] as Record<string, unknown>;
    workspace["fabricApplication"] = {
      mode: "fabricEmbed",
      preview: true,
      workspaceId: "11111111-1111-4111-8111-111111111111",
      itemId: "66666666-6666-4666-8666-666666666666",
      itemType: "realTimeDashboard",
      capacitySku: "F",
      authentication: "delegatedUser",
      delegatedPermissions: ["Fabric.Embed"],
      userMustHaveItemAccess: true,
    };

    expect(validateApplication(application)).toBe(false);
  });

  it.each([
    {
      mode: "fabricEmbed",
      preview: true,
      workspaceId: "11111111-1111-4111-8111-111111111111",
      itemId: "66666666-6666-4666-8666-666666666666",
      itemType: "realTimeDashboard",
      capacitySku: "F",
      authentication: "delegatedUser",
      delegatedPermissions: ["Fabric.Embed", "KQLDashboard.Read.All"],
      userMustHaveItemAccess: true,
    },
    {
      mode: "extensibilityToolkit",
      manifestPackage: "Contoso.DataWorkspace.1.0.0.nupkg",
      hostedByApplication: true,
      developerModeRequired: true,
      tenantDeveloperSettingsRequired: true,
      fabricAdminPublicationRequired: true,
    },
  ])("accepts Fabric application mode $mode", async (fabricApplication) => {
    const application = await readJson(
      "../../../examples/app-data-agent-workspace.json",
    ) as Record<string, unknown>;
    const workspace = application["dataAgentWorkspace"] as Record<string, unknown>;
    workspace["fabricApplication"] = fabricApplication;

    expect(validateApplication(application), validateApplication.errors?.[0]?.message).toBe(
      true,
    );
  });

  it("requires uploaded-data-driven deterministic frontend generation", async () => {
    const application = await readJson(
      "../../../examples/app-data-agent-workspace.json",
    ) as Record<string, unknown>;
    const workspace = application["dataAgentWorkspace"] as Record<string, unknown>;
    const frontend = workspace["frontendGeneration"] as Record<string, unknown>;
    frontend["primaryInput"] = "prompt";
    frontend["deterministicGeneration"] = false;

    expect(validateApplication(application)).toBe(false);
  });
});

describe("platform policy schema", () => {
  it("accepts the example policy", async () => {
    const policy = await readJson("../../../examples/platform-policy.json");

    expect(validatePlatformPolicy(policy), validatePlatformPolicy.errors?.[0]?.message).toBe(
      true,
    );
  });
});

describe("data-agent domain contracts", () => {
  it("represents sessions, profiles, plans, and explainable ECharts proposals", () => {
    const session: ConversationSession = {
      id: "session-1",
      userId: "user-1",
      datasetIds: ["dataset-1"],
      createdAt: "2026-07-30T20:00:00Z",
      updatedAt: "2026-07-30T20:00:00Z",
      expiresAt: "2026-08-06T20:00:00Z",
    };
    const profile: DatasetProfile = {
      datasetId: "dataset-1",
      generatedAt: "2026-07-30T20:01:00Z",
      rowCount: 10,
      columns: [{
        name: "revenue",
        inferredType: "number",
        nullable: false,
        missingCount: 0,
      }],
      qualityFindings: [],
      relationshipFindings: [],
    };
    const plan: AnalysisPlan = {
      id: "plan-1",
      sessionId: session.id,
      goal: "Explain revenue by month.",
      clarifyingQuestions: [],
      assumptions: ["Revenue is reported in USD."],
      datasetIds: [profile.datasetId],
      steps: [{
        id: "step-1",
        description: "Aggregate revenue by month.",
        operation: "group-and-sum",
        datasetIds: [profile.datasetId],
      }],
      status: "awaitingApproval",
    };
    const proposal: VisualizationProposal = {
      id: "proposal-1",
      analysisPlanId: plan.id,
      title: "Monthly revenue",
      rationale: "A line chart makes the time trend visible.",
      dataMapping: { x: "month", y: "revenue" },
      echartsOption: { series: [{ type: "line" }] },
      accessibleSummary: "Monthly revenue line chart.",
      provenance: {
        datasetIds: [profile.datasetId],
        sourceReferences: ["upload:dataset-1"],
        transformationSteps: ["group-and-sum"],
        queryOrCodeDigest: "sha256:example",
        generatedAt: "2026-07-30T20:02:00Z",
      },
      status: "proposed",
    };
    const frontend: FrontendProposal = {
      id: "frontend-1",
      sessionId: session.id,
      datasetIds: session.datasetIds,
      datasetDigests: ["sha256:dataset"],
      applicationLayout: {
        regions: ["filters", "summary", "details"],
        responsiveBehavior: "Stack regions on narrow viewports.",
      },
      componentHierarchy: [
        { id: "filters", type: "filter", dataBinding: "month" },
        { id: "revenue", type: "kpiCard", dataBinding: "revenue" },
        { id: "trend", type: "chart", dataBinding: "proposal-1" },
        { id: "details", type: "table", dataBinding: "dataset-1" },
      ],
      filters: ["month"],
      kpiCards: ["revenue"],
      visualizationProposalIds: [proposal.id],
      tables: ["details"],
      livePreviewUrl: "https://preview.example.com/frontend-1/1",
      status: "accepted",
      version: 1,
    };
    const artifact: ApprovedReactFrontendArtifact = {
      frontendProposalId: frontend.id,
      proposalVersion: frontend.version,
      datasetDigests: frontend.datasetDigests,
      generationInputDigest: "sha256:generation-input",
      files: [{
        path: "src/generated/Dashboard.tsx",
        content: "export function Dashboard() { return null; }",
        contentDigest: "sha256:file",
      }],
      configurationPrPath: "generated/agentic-data-workspace/frontend",
      approvedBy: "user-1",
      approvedAt: "2026-07-30T20:03:00Z",
    };

    expect(proposal.provenance.datasetIds).toEqual(session.datasetIds);
    expect(artifact.datasetDigests).toEqual(frontend.datasetDigests);
  });
});
