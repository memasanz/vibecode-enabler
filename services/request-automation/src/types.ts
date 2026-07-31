import type { Application, PlatformPolicy } from "@vibecode/contracts";

export interface AutomationRequest {
  requestId: string;
  application: Application;
  generatedFiles?: GeneratedApplicationFile[];
}

export interface GeneratedApplicationFile {
  path: string;
  content: string;
}

export interface AutomationResult {
  requestId: string;
  correlationId: string;
  repository: string;
  issueUrl: string;
  pullRequestUrl: string;
  branch: string;
  configurationPath: string;
  configurationSha256: string;
  mode: "github" | "mock";
}

export interface PolicyResult {
  allowed: boolean;
  errors: string[];
}

export interface AutomationDependencies {
  policy: PlatformPolicy;
  evaluatePolicy(application: Application, policy: PlatformPolicy): PolicyResult;
}

export interface RequestCoordinates {
  branch: string;
  configurationPath: string;
  commitMessage: string;
  issueTitle: string;
  pullRequestTitle: string;
  marker: string;
}
