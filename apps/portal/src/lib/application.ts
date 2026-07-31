import {
  formatValidationErrors,
  validateApplication,
  type Application,
  type DataClassification,
  type DataAgentWorkspace,
  type DataMode,
  type Environment,
  type FabricApplicationMode,
  type FabricNetworkMode,
  type HostingPlatform,
  type IngressMode,
  type PlatformPolicy,
  type Runtime,
  type SloProfile,
  type VisualizationTemplate,
  type WriteOperation,
} from "@vibecode/contracts";

export interface FormState {
  name: string;
  displayName: string;
  description: string;
  ownerTeam: string;
  ownerContact: string;
  costCenter: string;
  dataClassification: DataClassification;
  repository: string;
  ref: string;
  sourcePath: string;
  buildStrategy: "source" | "dockerfile";
  runtime: Runtime;
  dockerfile: string;
  hostingPlatform: HostingPlatform;
  fabricApplicationMode: "none" | FabricApplicationMode;
  fabricAppWorkspaceId: string;
  fabricDataAgentId: string;
  fabricNetworkMode: FabricNetworkMode;
  fabricItemId: string;
  fabricManifestPackage: string;
  ingressMode: IngressMode;
  domain: string;
  dataMode: DataMode;
  workspaceId: string;
  databaseId: string;
  approvedObjects: string;
  businessJustification: string;
  allowedOperations: WriteOperation[];
  idempotencyPlan: string;
  auditPlan: string;
  recoveryPlan: string;
  environment: Environment;
  region: string;
  resourceProfile: string;
  sloProfile: SloProfile;
  egressProfile: string;
  lifecycleStage: "preview" | "active" | "retiring";
  reviewBy: string;
  expiresAt: string;
  useDesignReference: boolean;
  designSourceUrl: string;
  authorizationBasis: "customerOwned" | "writtenPermission";
  authorizationConfirmedBy: string;
  authorizationConfirmedAt: string;
  evidenceReference: string;
  authorizationAcknowledged: boolean;
  customerStatement: string;
  crawlPaths: string;
  maxPages: number;
  visualizationTemplates: VisualizationTemplate[];
  securityApprovalId: string;
  securityApprovedBy: string;
  securityApprovedAt: string;
  dataApprovalId: string;
  dataApprovedBy: string;
  dataApprovedAt: string;
  productionApprovalId: string;
  productionApprovedBy: string;
  productionApprovedAt: string;
  writeConsent: boolean;
}

const dateInDays = (days: number): string => {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

export function createInitialForm(): FormState {
  return {
    name: "",
    displayName: "",
    description: "",
    ownerTeam: "",
    ownerContact: "",
    costCenter: "",
    dataClassification: "internal",
    repository: "",
    ref: "main",
    sourcePath: "",
    buildStrategy: "source",
    runtime: "node",
    dockerfile: "Dockerfile",
    hostingPlatform: "appService",
    fabricApplicationMode: "none",
    fabricAppWorkspaceId: "",
    fabricDataAgentId: "",
    fabricNetworkMode: "workspacePrivateLink",
    fabricItemId: "",
    fabricManifestPackage: "Vibecode.DataWorkspace.1.0.0.nupkg",
    ingressMode: "privateOnly",
    domain: "",
    dataMode: "none",
    workspaceId: "",
    databaseId: "",
    approvedObjects: "",
    businessJustification: "",
    allowedOperations: ["insert"],
    idempotencyPlan: "",
    auditPlan: "",
    recoveryPlan: "",
    environment: "development",
    region: "eastus2",
    resourceProfile: "small",
    sloProfile: "Sandbox",
    egressProfile: "restricted-web",
    lifecycleStage: "preview",
    reviewBy: dateInDays(90),
    expiresAt: `${dateInDays(180)}T23:59:59Z`,
    useDesignReference: false,
    designSourceUrl: "",
    authorizationBasis: "customerOwned",
    authorizationConfirmedBy: "",
    authorizationConfirmedAt: "",
    evidenceReference: "",
    authorizationAcknowledged: false,
    customerStatement: "",
    crawlPaths: "/",
    maxPages: 10,
    visualizationTemplates: [],
    securityApprovalId: "",
    securityApprovedBy: "",
    securityApprovedAt: "",
    dataApprovalId: "",
    dataApprovedBy: "",
    dataApprovedAt: "",
    productionApprovalId: "",
    productionApprovedBy: "",
    productionApprovedAt: "",
    writeConsent: false,
  };
}

const optional = (value: string): string | undefined =>
  value.trim() || undefined;

const approval = (id: string, approvedBy: string, approvedAt: string) =>
  id && approvedBy && approvedAt ? { id, approvedBy, approvedAt } : undefined;

export function buildApplication(form: FormState): Application {
  const security = approval(
    form.securityApprovalId,
    form.securityApprovedBy,
    form.securityApprovedAt,
  );
  const dataWriteback = approval(
    form.dataApprovalId,
    form.dataApprovedBy,
    form.dataApprovedAt,
  );
  const production = approval(
    form.productionApprovalId,
    form.productionApprovedBy,
    form.productionApprovedAt,
  );
  const approvals =
    security || dataWriteback || production
      ? { ...(security && { security }), ...(dataWriteback && { dataWriteback }), ...(production && { production }) }
      : undefined;
  const application: Application = {
    apiVersion: "vibecode.platform/v1",
    kind: "Application",
    metadata: {
      name: form.name.trim(),
      displayName: form.displayName.trim(),
      ...(optional(form.description) && { description: form.description.trim() }),
      owner: { team: form.ownerTeam.trim(), contact: form.ownerContact.trim() },
      costCenter: form.costCenter.trim(),
      dataClassification: form.dataClassification,
    },
    source: {
      repository: form.repository.trim(),
      ref: form.ref.trim(),
      ...(optional(form.sourcePath) && { path: form.sourcePath.trim() }),
      build:
        form.buildStrategy === "source"
          ? { strategy: "source", runtime: form.runtime }
          : { strategy: "dockerfile", dockerfile: form.dockerfile.trim() },
    },
    hosting: { platform: form.hostingPlatform },
    ingress: { mode: form.ingressMode },
    data:
      form.dataMode === "none"
        ? { mode: "none" }
        : {
            mode: form.dataMode,
            fabric: {
              workspaceId: form.workspaceId.trim(),
              databaseId: form.databaseId.trim(),
              approvedObjects: splitList(form.approvedObjects),
              ...(form.dataMode === "writeBack" && {
                writeBackControls: {
                  businessJustification: form.businessJustification.trim(),
                  allowedOperations: form.allowedOperations,
                  idempotencyPlan: form.idempotencyPlan.trim(),
                  auditPlan: form.auditPlan.trim(),
                  recoveryPlan: form.recoveryPlan.trim(),
                },
              }),
            },
          },
    environment: form.environment,
    region: form.region,
    resourceProfile: form.resourceProfile,
    sloProfile: form.sloProfile,
    egressProfile: form.egressProfile,
    dataAgentWorkspace: buildDataAgentWorkspace(form),
    ...(form.ingressMode === "controlledPublic" && { domain: form.domain.trim() }),
    generation: {
      framework: "react",
      ...(form.useDesignReference && {
        designIntelligence: {
          sourceUrl: form.designSourceUrl.trim(),
          authorization: {
            basis: form.authorizationBasis,
            confirmedBy: form.authorizationConfirmedBy.trim(),
            confirmedAt: form.authorizationConfirmedAt,
            ...(optional(form.evidenceReference) && {
              evidenceReference: form.evidenceReference.trim(),
            }),
          },
          customerConfirmation: {
            confirmed: form.authorizationAcknowledged as true,
            statement: form.customerStatement.trim(),
          },
          crawlScope: { allowedPaths: splitList(form.crawlPaths), maxPages: form.maxPages },
          review: { status: "pending" },
        },
      }),
      ...(form.visualizationTemplates.length > 0 && {
        visualization: {
          engine: "apacheECharts",
          templates: form.visualizationTemplates,
          responsive: true,
          tooltips: true,
          contextualZoomAndFiltering: true,
          ariaLabels: true,
          themeIntegration: true,
          performanceOptimized: true,
          accessibleDataTables: true,
        },
      }),
    },
    lifecycle: {
      stage: form.lifecycleStage,
      reviewBy: form.reviewBy,
      ...((form.lifecycleStage === "preview" || form.lifecycleStage === "retiring") && {
        expiresAt: form.expiresAt,
      }),
    },
    ...(approvals && { approvals }),
  };
  return application;
}

function buildDataAgentWorkspace(form: FormState): NonNullable<Application["dataAgentWorkspace"]> {
  const fabricApplication: DataAgentWorkspace["fabricApplication"] =
    form.fabricApplicationMode === "fabricIqDataAgent"
    ? {
        mode: "fabricIqDataAgent" as const,
        preview: true as const,
        workspaceId: form.fabricAppWorkspaceId.trim(),
        dataAgentId: form.fabricDataAgentId.trim(),
        published: true as const,
        authentication: "delegatedUserOBO" as const,
        delegatedPermission: "DataAgent.Execute.All" as const,
        adminConsentGranted: true as const,
        networkMode: form.fabricNetworkMode,
      }
    : form.fabricApplicationMode === "fabricEmbed"
      ? {
          mode: "fabricEmbed" as const,
          preview: true as const,
          workspaceId: form.fabricAppWorkspaceId.trim(),
          itemId: form.fabricItemId.trim(),
          itemType: "realTimeDashboard" as const,
          capacitySku: "F" as const,
          authentication: "delegatedUser" as const,
          delegatedPermissions: ["Fabric.Embed", "KQLDashboard.Read.All"],
          userMustHaveItemAccess: true as const,
        }
      : form.fabricApplicationMode === "extensibilityToolkit"
        ? {
            mode: "extensibilityToolkit" as const,
            manifestPackage: form.fabricManifestPackage.trim(),
            hostedByApplication: true as const,
            developerModeRequired: true as const,
            tenantDeveloperSettingsRequired: true as const,
            fabricAdminPublicationRequired: true as const,
          }
        : undefined;

  return {
    architecture: { frontend: "react", backend: "pythonFastApi" },
    uploads: {
      enabled: true,
      formats: ["xlsx", "csv", "json", "jsonl"],
      maxFileSizeMiB: 100,
      retentionHours: 72,
      malwareScan: true,
    },
    ...(fabricApplication && { fabricApplication }),
    conversations: { resumable: true, sessionTtlHours: 168, isolateByUser: true },
    profiling: {
      automatic: true,
      includeSchema: true,
      includeQuality: true,
      includeStatistics: true,
      includeRelationships: true,
    },
    agent: {
      askClarifyingQuestions: true,
      requireAnalysisPlan: true,
      explainRecommendations: true,
      treatSourceContentAsUntrusted: true,
      ignoreDataEmbeddedInstructions: true,
      toolAllowlistRequired: true,
    },
    visualizationProposals: {
      engine: "apacheECharts",
      structuredOptionsOnly: true,
      executableCodeAllowed: false,
      requireRationale: true,
      requireDataMapping: true,
      decisions: ["accepted", "edited", "rejected"],
    },
    frontendGeneration: {
      primaryInput: "uploadedData",
      proposeApplicationLayout: true,
      proposeComponentHierarchy: true,
      requiredComponents: ["filters", "kpiCards", "charts", "tables"],
      liveReactPreview: true,
      decisions: ["accepted", "edited", "rejected"],
      generateApprovedFiles: true,
      deterministicGeneration: true,
      configurationPrDestination: true,
      bindApprovalToDatasetDigest: true,
      fileManifestRequired: true,
    },
    provenance: {
      sourceReferences: true,
      transformationLineage: true,
      queryOrCodeDigest: true,
      timestamps: true,
    },
    privacy: {
      useCustomerDataForTraining: false,
      minimizePromptData: true,
      redactSensitiveValues: true,
      enforceDatasetAuthorization: true,
    },
    approvals: {
      analysisPlanRequired: true,
      visualizationRequired: true,
      exportRequired: true,
      writeDataRequired: true,
    },
  };
}

export function splitList(value: string): string[] {
  return [...new Set(value.split(/[\n,]/u).map((item) => item.trim()).filter(Boolean))];
}

export function validateContract(application: Application): string[] {
  return validateApplication(application)
    ? []
    : formatValidationErrors(validateApplication.errors);
}

export interface PolicyEvaluation {
  errors: string[];
  recommendations: string[];
  costBand: "low" | "medium" | "high" | "unknown";
  securityImplications: string[];
  requiredApprovals: string[];
}

export function evaluateApplicationPolicy(
  application: Application,
  policy: PlatformPolicy,
): PolicyEvaluation {
  const errors: string[] = [];
  const spec = policy.spec;
  const allowed = <T>(values: readonly T[], value: T, label: string) => {
    if (!values.includes(value)) errors.push(`${label} “${String(value)}” is not allowed by ${policy.metadata.name}.`);
  };
  allowed(spec.allowedHostingPlatforms, application.hosting.platform, "Hosting platform");
  allowed(spec.allowedIngressModes, application.ingress.mode, "Ingress mode");
  allowed(spec.allowedDataModes, application.data.mode, "Data mode");
  allowed(spec.allowedEnvironments, application.environment, "Environment");
  allowed(spec.allowedRegions, application.region, "Region");
  allowed(spec.allowedSloProfiles, application.sloProfile, "SLO profile");
  allowed(spec.allowedEgressProfiles, application.egressProfile, "Egress profile");
  const profile = spec.resourceProfiles.find(({ name }) => name === application.resourceProfile);
  if (!profile) errors.push(`Resource profile “${application.resourceProfile}” is not allowed.`);
  if (application.data.fabric) {
    allowed(spec.fabric.allowedWorkspaceIds, application.data.fabric.workspaceId, "Fabric workspace");
    allowed(spec.fabric.allowedDatabaseIds, application.data.fabric.databaseId, "Fabric database");
  }
  const fabricApplication = application.dataAgentWorkspace?.fabricApplication;
  if (fabricApplication) {
    allowed(
      spec.dataAgentWorkspace.allowedFabricApplicationModes,
      fabricApplication.mode,
      "Fabric application mode",
    );
    if ("workspaceId" in fabricApplication) {
      allowed(
        spec.fabric.allowedWorkspaceIds,
        fabricApplication.workspaceId,
        "Fabric application workspace",
      );
    }
  }
  if (application.generation?.designIntelligence) {
    if (!spec.designIntelligence.enabled) errors.push("Design references are disabled by policy.");
    if (application.generation.designIntelligence.crawlScope.maxPages > spec.designIntelligence.maxPagesPerRequest) {
      errors.push(`Design crawl is limited to ${spec.designIntelligence.maxPagesPerRequest} pages.`);
    }
    if (
      application.generation.designIntelligence.authorization.basis === "writtenPermission" &&
      !application.generation.designIntelligence.authorization.evidenceReference
    ) {
      errors.push("Written design-reference permission requires an evidence reference.");
    }
  }
  const recommendations = [
    application.hosting.platform === "appService"
      ? "App Service fits a conventional supported-runtime web app and keeps operations simple."
      : "Container Apps fits containerized or revision-based workloads and can scale to zero.",
    application.data.mode === "none"
      ? "No Fabric access is the least-privilege default."
      : application.data.mode === "readOnly"
        ? "Read-only Fabric access prevents the app from changing the system of record."
        : "Writeback should be narrowly scoped, auditable, idempotent, and recoverable.",
    fabricApplication?.mode === "extensibilityToolkit"
      ? "The pipeline prepares a signed-off Fabric workload package for tenant-admin upload; Fabric currently publishes internal workloads through the Admin Portal."
      : fabricApplication
        ? "Fabric application access uses the declared delegated-user permissions and published item."
        : "A private Azure web app is the simplest deployment surface.",
  ];
  const securityImplications = [
    application.ingress.mode === "privateOnly"
      ? "Private ingress avoids direct internet exposure and requires approved private connectivity."
      : "Controlled public ingress keeps the origin private behind Front Door Premium, WAF, HTTPS, and domain controls.",
    "Deployment uses reviewable configuration and short-lived identity; the portal does not execute user-authored infrastructure or shell code.",
  ];
  if (application.generation?.designIntelligence) {
    securityImplications.push("Only authorized public pages are analyzed. Credentials, copied HTML/CSS, text, images, logos, fonts, and distinctive trade dress are excluded.");
  }
  const requiredApprovals = [
    ...(application.ingress.mode === "controlledPublic" ? ["Security/network"] : []),
    ...(application.data.mode === "writeBack" ? ["Fabric data owner"] : []),
    ...(application.environment === "production" ? ["Production environment"] : []),
    ...(application.generation?.designIntelligence ? ["Human design-reference review"] : []),
    ...(fabricApplication ? ["Fabric tenant/application administrator"] : []),
  ];
  return {
    errors,
    recommendations,
    costBand: profile?.costBand ?? "unknown",
    securityImplications,
    requiredApprovals,
  };
}
