import {
  validateApplication,
  validatePlatformPolicy,
  type Application,
  type PlatformPolicy,
} from "@vibecode/contracts";
import type { ErrorObject } from "ajv";

export type PolicyDocument = "application" | "platformPolicy";

export interface ValidationIssue {
  code: string;
  document: PolicyDocument;
  path: string;
  message: string;
}

export interface PolicyValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
}

const schemaMessages: Readonly<Record<string, string>> = {
  additionalProperties: "contains an unsupported property",
  const: "must use the required value",
  enum: "contains an unsupported value",
  format: "has an invalid format",
  maxItems: "contains too many items",
  maxLength: "is too long",
  maximum: "is above the allowed maximum",
  minItems: "does not contain enough items",
  minLength: "is too short",
  minimum: "is below the allowed minimum",
  multipleOf: "has an unsupported increment",
  not: "contains a forbidden combination",
  pattern: "has an invalid format",
  required: "is missing a required property",
  type: "has an invalid type",
  uniqueItems: "contains duplicate items",
};

function safePath(path: string): string {
  if (!path || !/^\/(?:[^/~]|~[01]|\/)*$/u.test(path)) {
    return "/";
  }
  return path.slice(0, 512);
}

function normalizeSchemaErrors(
  document: PolicyDocument,
  errors: ErrorObject[] | null | undefined,
): ValidationIssue[] {
  return (errors ?? []).map((error) => ({
    code: `${document === "application" ? "APP" : "POLICY"}_SCHEMA_${error.keyword.toUpperCase()}`,
    document,
    path: safePath(error.instancePath),
    message: schemaMessages[error.keyword] ?? "is invalid",
  }));
}

function issue(
  code: string,
  path: string,
  message: string,
  document: PolicyDocument = "application",
): ValidationIssue {
  return { code, document, path, message };
}

function allowed<T>(value: T, values: readonly T[]): boolean {
  return values.includes(value);
}

function validateApplicationAgainstPolicy(
  application: Application,
  policy: PlatformPolicy,
): ValidationIssue[] {
  const errors: ValidationIssue[] = [];
  const { spec } = policy;

  if (!allowed(application.hosting.platform, spec.allowedHostingPlatforms)) {
    errors.push(issue("HOSTING_NOT_ALLOWED", "/hosting/platform", "hosting platform is not allowed by policy"));
  }
  if (!allowed(application.ingress.mode, spec.allowedIngressModes)) {
    errors.push(issue("INGRESS_NOT_ALLOWED", "/ingress/mode", "ingress mode is not allowed by policy"));
  }
  if (!allowed(application.data.mode, spec.allowedDataModes)) {
    errors.push(issue("DATA_MODE_NOT_ALLOWED", "/data/mode", "data mode is not allowed by policy"));
  }
  if (!allowed(application.environment, spec.allowedEnvironments)) {
    errors.push(issue("ENVIRONMENT_NOT_ALLOWED", "/environment", "environment is not allowed by policy"));
  }
  if (!allowed(application.region, spec.allowedRegions)) {
    errors.push(issue("REGION_NOT_ALLOWED", "/region", "region is not allowed by policy"));
  }
  if (!allowed(application.sloProfile, spec.allowedSloProfiles)) {
    errors.push(issue("SLO_NOT_ALLOWED", "/sloProfile", "SLO profile is not allowed by policy"));
  }
  if (!allowed(application.egressProfile, spec.allowedEgressProfiles)) {
    errors.push(issue("EGRESS_NOT_ALLOWED", "/egressProfile", "egress profile is not allowed by policy"));
  }

  const profile = spec.resourceProfiles.find(({ name }) => name === application.resourceProfile);
  if (!profile) {
    errors.push(issue("PROFILE_NOT_ALLOWED", "/resourceProfile", "resource profile is not defined by policy"));
  } else if (application.hosting.platform === "appService" && !profile.appService) {
    errors.push(issue("PROFILE_UNAVAILABLE_FOR_HOSTING", "/resourceProfile", "resource profile is unavailable for the selected hosting platform"));
  } else if (application.hosting.platform === "containerApps" && !profile.containerApps) {
    errors.push(issue("PROFILE_UNAVAILABLE_FOR_HOSTING", "/resourceProfile", "resource profile is unavailable for the selected hosting platform"));
  }

  if (application.data.fabric) {
    if (!spec.fabric.allowedWorkspaceIds.includes(application.data.fabric.workspaceId)) {
      errors.push(issue("FABRIC_WORKSPACE_NOT_ALLOWED", "/data/fabric/workspaceId", "Fabric workspace is not allowed by policy"));
    }
    if (!spec.fabric.allowedDatabaseIds.includes(application.data.fabric.databaseId)) {
      errors.push(issue("FABRIC_DATABASE_NOT_ALLOWED", "/data/fabric/databaseId", "Fabric database is not allowed by policy"));
    }
  }

  if (application.ingress.mode === "controlledPublic") {
    if (!application.domain) {
      errors.push(issue("PUBLIC_DOMAIN_REQUIRED", "/domain", "controlled-public ingress requires an approved domain"));
    }
    if (!application.approvals?.security) {
      errors.push(issue("PUBLIC_SECURITY_APPROVAL_REQUIRED", "/approvals/security", "controlled-public ingress requires security approval"));
    }
  }

  if (application.data.mode === "writeBack") {
    if (!application.data.fabric?.writeBackControls) {
      errors.push(issue("WRITEBACK_CONTROLS_REQUIRED", "/data/fabric/writeBackControls", "writeback requires bounded controls"));
    }
    if (!application.approvals?.dataWriteback) {
      errors.push(issue("WRITEBACK_APPROVAL_REQUIRED", "/approvals/dataWriteback", "writeback requires data-owner approval"));
    }
  }

  if (application.environment === "production" && !application.approvals?.production) {
    errors.push(issue("PRODUCTION_APPROVAL_REQUIRED", "/approvals/production", "production requires platform approval"));
  }

  const design = application.generation?.designIntelligence;
  if (design) {
    const designPolicy = spec.designIntelligence;
    if (!designPolicy.enabled) {
      errors.push(issue("DESIGN_INTELLIGENCE_DISABLED", "/generation/designIntelligence", "design intelligence is disabled by policy"));
    }
    if (design.crawlScope.maxPages > designPolicy.maxPagesPerRequest) {
      errors.push(issue("DESIGN_PAGE_LIMIT_EXCEEDED", "/generation/designIntelligence/crawlScope/maxPages", "crawl page limit exceeds policy"));
    }
    if (design.authorization.basis === "writtenPermission" && !design.authorization.evidenceReference) {
      errors.push(issue("DESIGN_AUTHORIZATION_EVIDENCE_REQUIRED", "/generation/designIntelligence/authorization/evidenceReference", "written permission requires an evidence reference"));
    }
    if (designPolicy.requireCustomerConfirmation && !design.customerConfirmation.confirmed) {
      errors.push(issue("DESIGN_CONFIRMATION_REQUIRED", "/generation/designIntelligence/customerConfirmation/confirmed", "customer confirmation is required by policy"));
    }
    if (designPolicy.requireHumanReview && design.review.status !== "approved") {
      errors.push(issue("DESIGN_REVIEW_REQUIRED", "/generation/designIntelligence/review/status", "design intelligence requires approved human review"));
    }
  }

  const visualization = application.generation?.visualization;
  if (application.generation?.framework === "react" && visualization) {
    if (visualization.engine !== spec.visualization.defaultReactEngine) {
      errors.push(issue("REACT_VISUALIZATION_ENGINE_REQUIRED", "/generation/visualization/engine", "React visualization must use the policy engine"));
    }
    if (spec.visualization.requireAccessibleDataTables && !visualization.accessibleDataTables) {
      errors.push(issue("ACCESSIBLE_DATA_TABLE_REQUIRED", "/generation/visualization/accessibleDataTables", "React visualization requires accessible data tables"));
    }
    if (
      !visualization.responsive ||
      !visualization.tooltips ||
      !visualization.contextualZoomAndFiltering ||
      !visualization.ariaLabels ||
      !visualization.themeIntegration ||
      !visualization.performanceOptimized
    ) {
      errors.push(issue("REACT_VISUALIZATION_CONTROLS_REQUIRED", "/generation/visualization", "React visualization is missing required governed controls"));
    }
  }

  return errors;
}

export function validatePolicy(
  applicationInput: unknown,
  policyInput: unknown,
): PolicyValidationResult {
  const applicationValid = validateApplication(applicationInput);
  const applicationErrors = applicationValid
    ? []
    : normalizeSchemaErrors("application", validateApplication.errors);

  const policyValid = validatePlatformPolicy(policyInput);
  const policyErrors = policyValid
    ? []
    : normalizeSchemaErrors("platformPolicy", validatePlatformPolicy.errors);

  const errors = [...applicationErrors, ...policyErrors];
  if (applicationValid && policyValid) {
    errors.push(...validateApplicationAgainstPolicy(applicationInput, policyInput));
  }

  return { valid: errors.length === 0, errors };
}

export const validateApplicationPolicy = validatePolicy;
