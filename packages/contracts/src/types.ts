export type HostingPlatform = "appService" | "containerApps";
export type IngressMode = "privateOnly" | "controlledPublic";
export type DataMode = "none" | "readOnly" | "writeBack";
export type Environment = "development" | "test" | "production";
export type SloProfile = "Sandbox" | "Standard" | "Critical";
export type DataClassification =
  | "public"
  | "internal"
  | "confidential"
  | "restricted";
export type Runtime = "dotnet" | "node" | "python" | "java" | "static";
export type WriteOperation = "insert" | "update" | "delete" | "execute";
export type DatasetSourceType = "upload" | "fabric";
export type UploadFormat = "csv" | "json" | "jsonl" | "xlsx";
export type FabricApplicationMode =
  | "fabricIqDataAgent"
  | "fabricEmbed"
  | "extensibilityToolkit";
export type FabricNetworkMode =
  | "public"
  | "tenantPrivateLink"
  | "workspacePrivateLink";
export type ApprovalDecision = "accepted" | "edited" | "rejected";
export type AnalysisPlanStatus =
  | "draft"
  | "awaitingClarification"
  | "awaitingApproval"
  | "approved"
  | "executing"
  | "completed"
  | "rejected";
export type VisualizationProposalStatus =
  | "proposed"
  | "accepted"
  | "edited"
  | "rejected";
export type VisualizationTemplate =
  | "kpiRevenue"
  | "kpiRetention"
  | "kpiSatisfaction"
  | "lineTrend"
  | "sortedBarSegments"
  | "funnel"
  | "heatmap"
  | "scatterplot"
  | "chartAdjacentTable";

export interface ApprovalReference {
  id: string;
  approvedBy: string;
  approvedAt: string;
}

export interface SourceBuild {
  strategy: "source" | "dockerfile";
  dockerfile?: string;
  runtime?: Runtime;
}

export interface FabricWriteBackControls {
  businessJustification: string;
  allowedOperations: WriteOperation[];
  idempotencyPlan: string;
  auditPlan: string;
  recoveryPlan: string;
}

export interface FabricApplicationData {
  workspaceId: string;
  databaseId: string;
  approvedObjects: string[];
  writeBackControls?: FabricWriteBackControls;
}

export interface FabricIqDataAgentConnection {
  mode: "fabricIqDataAgent";
  preview: true;
  workspaceId: string;
  dataAgentId: string;
  published: true;
  authentication: "delegatedUserOBO";
  delegatedPermission: "DataAgent.Execute.All";
  adminConsentGranted: true;
  networkMode: FabricNetworkMode;
}

export interface FabricEmbedConnection {
  mode: "fabricEmbed";
  preview: true;
  workspaceId: string;
  itemId: string;
  itemType: "realTimeDashboard";
  capacitySku: "F";
  authentication: "delegatedUser";
  delegatedPermissions: Array<
    "Fabric.Embed" | "KQLDashboard.Read.All" | "Workspace.Read.All"
  >;
  userMustHaveItemAccess: true;
}

export interface FabricExtensibilityToolkitConnection {
  mode: "extensibilityToolkit";
  manifestPackage: string;
  hostedByApplication: true;
  developerModeRequired: true;
  tenantDeveloperSettingsRequired: true;
  fabricAdminPublicationRequired: true;
}

export type FabricApplicationConnection =
  | FabricIqDataAgentConnection
  | FabricEmbedConnection
  | FabricExtensibilityToolkitConnection;

export interface DataAgentWorkspace {
  architecture: {
    frontend: "react";
    backend: "pythonFastApi";
  };
  uploads: {
    enabled: true;
    formats: UploadFormat[];
    maxFileSizeMiB: number;
    retentionHours: number;
    malwareScan: true;
  };
  fabricApplication?: FabricApplicationConnection;
  conversations: {
    resumable: true;
    sessionTtlHours: number;
    isolateByUser: true;
  };
  profiling: {
    automatic: true;
    includeSchema: true;
    includeQuality: true;
    includeStatistics: true;
    includeRelationships: true;
  };
  agent: {
    askClarifyingQuestions: true;
    requireAnalysisPlan: true;
    explainRecommendations: true;
    treatSourceContentAsUntrusted: true;
    ignoreDataEmbeddedInstructions: true;
    toolAllowlistRequired: true;
  };
  visualizationProposals: {
    engine: "apacheECharts";
    structuredOptionsOnly: true;
    executableCodeAllowed: false;
    requireRationale: true;
    requireDataMapping: true;
    decisions: ApprovalDecision[];
  };
  frontendGeneration: {
    primaryInput: "uploadedData";
    proposeApplicationLayout: true;
    proposeComponentHierarchy: true;
    requiredComponents: Array<"filters" | "kpiCards" | "charts" | "tables">;
    liveReactPreview: true;
    decisions: ApprovalDecision[];
    generateApprovedFiles: true;
    deterministicGeneration: true;
    configurationPrDestination: true;
    bindApprovalToDatasetDigest: true;
    fileManifestRequired: true;
  };
  provenance: {
    sourceReferences: true;
    transformationLineage: true;
    queryOrCodeDigest: true;
    timestamps: true;
  };
  privacy: {
    useCustomerDataForTraining: false;
    minimizePromptData: true;
    redactSensitiveValues: true;
    enforceDatasetAuthorization: true;
  };
  approvals: {
    analysisPlanRequired: true;
    visualizationRequired: true;
    exportRequired: true;
    writeDataRequired: true;
  };
}

export interface ConversationSession {
  id: string;
  userId: string;
  datasetIds: string[];
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface DatasetDescriptor {
  id: string;
  sessionId: string;
  sourceType: DatasetSourceType;
  displayName: string;
  classification: DataClassification;
  contentDigest: string;
}

export interface DatasetProfile {
  datasetId: string;
  generatedAt: string;
  rowCount: number;
  columns: Array<{
    name: string;
    inferredType: string;
    nullable: boolean;
    distinctCount?: number;
    missingCount: number;
  }>;
  qualityFindings: string[];
  relationshipFindings: string[];
}

export interface AnalysisPlan {
  id: string;
  sessionId: string;
  goal: string;
  clarifyingQuestions: string[];
  assumptions: string[];
  datasetIds: string[];
  steps: Array<{
    id: string;
    description: string;
    operation: string;
    datasetIds: string[];
  }>;
  status: AnalysisPlanStatus;
}

export interface ProvenanceRecord {
  datasetIds: string[];
  sourceReferences: string[];
  transformationSteps: string[];
  queryOrCodeDigest: string;
  generatedAt: string;
}

export interface VisualizationProposal {
  id: string;
  analysisPlanId: string;
  title: string;
  rationale: string;
  dataMapping: Record<string, string>;
  echartsOption: Record<string, unknown>;
  accessibleSummary: string;
  provenance: ProvenanceRecord;
  status: VisualizationProposalStatus;
}

export interface FrontendProposal {
  id: string;
  sessionId: string;
  datasetIds: string[];
  datasetDigests: string[];
  applicationLayout: {
    regions: string[];
    responsiveBehavior: string;
  };
  componentHierarchy: Array<{
    id: string;
    type: "filter" | "kpiCard" | "chart" | "table" | "container";
    parentId?: string;
    dataBinding?: string;
  }>;
  filters: string[];
  kpiCards: string[];
  visualizationProposalIds: string[];
  tables: string[];
  livePreviewUrl: string;
  status: VisualizationProposalStatus;
  version: number;
}

export interface GeneratedReactFile {
  path: string;
  content: string;
  contentDigest: string;
}

export interface ApprovedReactFrontendArtifact {
  frontendProposalId: string;
  proposalVersion: number;
  datasetDigests: string[];
  generationInputDigest: string;
  files: GeneratedReactFile[];
  configurationPrPath: string;
  approvedBy: string;
  approvedAt: string;
}

export interface Application {
  apiVersion: "vibecode.platform/v1";
  kind: "Application";
  metadata: {
    name: string;
    displayName: string;
    description?: string;
    owner: {
      team: string;
      contact: string;
    };
    costCenter: string;
    dataClassification: DataClassification;
    labels?: Record<string, string>;
  };
  source: {
    repository: string;
    ref: string;
    path?: string;
    build: SourceBuild;
  };
  hosting: {
    platform: HostingPlatform;
  };
  ingress: {
    mode: IngressMode;
  };
  data: {
    mode: DataMode;
    fabric?: FabricApplicationData;
  };
  environment: Environment;
  region: string;
  resourceProfile: string;
  sloProfile: SloProfile;
  egressProfile: string;
  domain?: string;
  dataAgentWorkspace?: DataAgentWorkspace;
  generation?: {
    framework: "react" | "other";
    designIntelligence?: {
      sourceUrl: string;
      authorization: {
        basis: "customerOwned" | "writtenPermission";
        confirmedBy: string;
        confirmedAt: string;
        evidenceReference?: string;
      };
      customerConfirmation: {
        confirmed: true;
        statement: string;
      };
      crawlScope: {
        allowedPaths: string[];
        maxPages: number;
      };
      review: {
        status: "pending" | "approved" | "rejected";
        reviewedBy?: string;
        reviewedAt?: string;
      };
    };
    visualization?: {
      engine: "apacheECharts" | "other";
      templates: VisualizationTemplate[];
      responsive: true;
      tooltips: true;
      contextualZoomAndFiltering: true;
      ariaLabels: true;
      themeIntegration: true;
      performanceOptimized: true;
      accessibleDataTables: true;
    };
  };
  lifecycle: {
    stage: "preview" | "active" | "retiring";
    expiresAt?: string;
    reviewBy: string;
  };
  approvals?: {
    security?: ApprovalReference;
    dataWriteback?: ApprovalReference;
    production?: ApprovalReference;
  };
}

export interface AppServiceResourceProfile {
  sku: string;
  capacity: number;
  maxInstances: number;
}

export interface ContainerAppsResourceProfile {
  workloadProfile: string;
  cpu: number;
  memoryGiB: number;
  minReplicas: number;
  maxReplicas: number;
}

export interface ResourceProfile {
  name: string;
  costBand: "low" | "medium" | "high";
  appService?: AppServiceResourceProfile;
  containerApps?: ContainerAppsResourceProfile;
}

export interface PlatformPolicy {
  apiVersion: "vibecode.platform/v1";
  kind: "PlatformPolicy";
  metadata: {
    name: string;
    version: string;
    description?: string;
  };
  spec: {
    allowedHostingPlatforms: HostingPlatform[];
    allowedIngressModes: IngressMode[];
    allowedDataModes: DataMode[];
    allowedEnvironments: Environment[];
    allowedRegions: string[];
    allowedSloProfiles: SloProfile[];
    allowedEgressProfiles: string[];
    resourceProfiles: ResourceProfile[];
    fabric: {
      allowedWorkspaceIds: string[];
      allowedDatabaseIds: string[];
    };
    designIntelligence: {
      enabled: boolean;
      publicContentOnly: true;
      credentialedScrapingAllowed: false;
      respectRobots: true;
      blockPrivateNetworks: true;
      requireCustomerConfirmation: true;
      requireHumanReview: true;
      maxPagesPerRequest: number;
      maxRequestsPerMinute: number;
    };
    visualization: {
      defaultReactEngine: "apacheECharts";
      requireReusableComponents: true;
      requireStructuredOptions: true;
      requireAccessibleDataTables: true;
    };
    dataAgentWorkspace: {
      enabled: boolean;
      allowedUploadFormats: UploadFormat[];
      maxUploadFileSizeMiB: number;
      maxUploadRetentionHours: number;
      allowedFabricApplicationModes: FabricApplicationMode[];
      allowedFabricNetworkModes: FabricNetworkMode[];
      requireClarification: true;
      requireAnalysisPlanApproval: true;
      requireVisualizationApproval: true;
      requireFrontendProposalApproval: true;
      requireUploadedDataAsPrimaryInput: true;
      requireLiveReactPreview: true;
      requireDeterministicPrGeneration: true;
      requireProvenance: true;
      requirePromptInjectionControls: true;
      requirePrivacyControls: true;
      requirePreviewApproval: true;
    };
    reviewers: Array<{
      id: string;
      role: "platform" | "security" | "data-owner";
    }>;
    previewFeatures: {
      enabled: boolean;
      allowed: string[];
    };
  };
}
