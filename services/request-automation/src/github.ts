import { createRequire } from "node:module";

import type { Application } from "@vibecode/contracts";

import { coordinates, sha256, stableJson } from "./deterministic.js";
import { renderIssue, renderPullRequest } from "./render.js";
import type {
  AutomationRequest,
  AutomationResult,
  PolicyResult,
} from "./types.js";

export interface OctokitLike {
  request(route: string, parameters: Record<string, unknown>): Promise<{
    data: unknown;
  }>;
}

interface GitHubAppLike {
  getInstallationOctokit(installationId: number): Promise<OctokitLike>;
}

interface GitHubAppConstructor {
  new (options: { appId: string; privateKey: string }): GitHubAppLike;
}

interface GitHubAppModule {
  App: GitHubAppConstructor;
}

export interface GitHubAuthentication {
  appId: string;
  privateKey: string;
  installationId: number;
}

function object(value: unknown, context: string): Record<string, unknown> {
  if (value === null || typeof value !== "object") {
    throw new Error(`GitHub returned invalid ${context} data`);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, context: string): string {
  if (typeof value !== "string") {
    throw new Error(`GitHub returned invalid ${context}`);
  }
  return value;
}

function number(value: unknown, context: string): number {
  if (typeof value !== "number") {
    throw new Error(`GitHub returned invalid ${context}`);
  }
  return value;
}

function array(value: unknown, context: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`GitHub returned invalid ${context}`);
  }
  return value;
}

function status(error: unknown): number | undefined {
  if (error !== null && typeof error === "object" && "status" in error) {
    const value = (error as { status?: unknown }).status;
    return typeof value === "number" ? value : undefined;
  }
  return undefined;
}

export async function createInstallationOctokit(
  authentication: GitHubAuthentication,
): Promise<OctokitLike> {
  const require = createRequire(import.meta.url);
  const imported = require("@octokit/app") as GitHubAppModule;
  const app = new imported.App({
    appId: authentication.appId,
    privateKey: authentication.privateKey,
  });
  return app.getInstallationOctokit(authentication.installationId);
}

export class GitHubAutomation {
  readonly #octokit: OctokitLike;
  readonly #owner: string;
  readonly #repo: string;

  public constructor(octokit: OctokitLike, repository: string) {
    this.#octokit = octokit;
    const [owner, repo] = repository.split("/");
    if (!owner || !repo) {
      throw new Error("Invalid allowlisted repository");
    }
    this.#owner = owner;
    this.#repo = repo;
  }

  public async submit(
    request: AutomationRequest,
    policy: PolicyResult,
    correlationId: string,
  ): Promise<AutomationResult> {
    const target = coordinates(request.requestId, request.application);
    const configuration = stableJson(request.application);
    const configurationSha256 = sha256(configuration);

    const repositoryResponse = await this.#octokit.request(
      "GET /repos/{owner}/{repo}",
      { owner: this.#owner, repo: this.#repo },
    );
    const repository = object(repositoryResponse.data, "repository");
    const defaultBranch = text(repository.default_branch, "default branch");
    const baseReferenceResponse = await this.#octokit.request(
      "GET /repos/{owner}/{repo}/git/ref/{ref}",
      {
        owner: this.#owner,
        repo: this.#repo,
        ref: `heads/${defaultBranch}`,
      },
    );
    const baseReference = object(baseReferenceResponse.data, "base reference");
    const baseObject = object(baseReference.object, "base reference object");
    const baseSha = text(baseObject.sha, "base SHA");

    const issueBody = renderIssue(
      request.requestId,
      request.application,
      target,
      correlationId,
    );
    const issue = await this.#upsertIssue(target.marker, target.issueTitle, issueBody);
    await this.#ensureBranch(target.branch, baseSha);
    await this.#upsertConfiguration(
      target.branch,
      target.configurationPath,
      target.commitMessage,
      configuration,
    );
    for (const file of request.generatedFiles ?? []) {
      await this.#upsertConfiguration(
        target.branch,
        file.path,
        `Generate approved data workspace file ${file.path}`,
        file.content,
      );
    }

    const pullRequestBody = renderPullRequest(
      request.requestId,
      request.application,
      target,
      policy,
      issue.url,
      correlationId,
      configurationSha256,
    );
    const pullRequestUrl = await this.#upsertPullRequest(
      target.branch,
      defaultBranch,
      target.pullRequestTitle,
      pullRequestBody,
    );
    return {
      requestId: request.requestId,
      correlationId,
      repository: `${this.#owner}/${this.#repo}`,
      issueUrl: issue.url,
      pullRequestUrl,
      branch: target.branch,
      configurationPath: target.configurationPath,
      configurationSha256,
      mode: "github",
    };
  }

  async #upsertIssue(
    marker: string,
    title: string,
    body: string,
  ): Promise<{ number: number; url: string }> {
    for (let page = 1; page <= 10; page += 1) {
      const response = await this.#octokit.request(
        "GET /repos/{owner}/{repo}/issues",
        {
          owner: this.#owner,
          repo: this.#repo,
          state: "all",
          per_page: 100,
          page,
        },
      );
      const issues = array(response.data, "issues");
      for (const candidate of issues) {
        const issue = object(candidate, "issue");
        if ("pull_request" in issue || !text(issue.body ?? "", "issue body").includes(marker)) {
          continue;
        }
        const issueNumber = number(issue.number, "issue number");
        const updated = await this.#octokit.request(
          "PATCH /repos/{owner}/{repo}/issues/{issue_number}",
          {
            owner: this.#owner,
            repo: this.#repo,
            issue_number: issueNumber,
            title,
            body,
            state: "open",
          },
        );
        return {
          number: issueNumber,
          url: text(object(updated.data, "updated issue").html_url, "issue URL"),
        };
      }
      if (issues.length < 100) {
        break;
      }
    }
    const created = await this.#octokit.request(
      "POST /repos/{owner}/{repo}/issues",
      { owner: this.#owner, repo: this.#repo, title, body },
    );
    const issue = object(created.data, "created issue");
    return {
      number: number(issue.number, "issue number"),
      url: text(issue.html_url, "issue URL"),
    };
  }

  async #ensureBranch(branch: string, baseSha: string): Promise<void> {
    try {
      await this.#octokit.request("GET /repos/{owner}/{repo}/git/ref/{ref}", {
        owner: this.#owner,
        repo: this.#repo,
        ref: `heads/${branch}`,
      });
    } catch (error) {
      if (status(error) !== 404) {
        throw error;
      }
      await this.#octokit.request("POST /repos/{owner}/{repo}/git/refs", {
        owner: this.#owner,
        repo: this.#repo,
        ref: `refs/heads/${branch}`,
        sha: baseSha,
      });
    }
  }

  async #upsertConfiguration(
    branch: string,
    path: string,
    message: string,
    content: string,
  ): Promise<void> {
    let existingSha: string | undefined;
    let existingContent: string | undefined;
    try {
      const response = await this.#octokit.request(
        "GET /repos/{owner}/{repo}/contents/{path}",
        { owner: this.#owner, repo: this.#repo, path, ref: branch },
      );
      const existing = object(response.data, "configuration");
      existingSha = text(existing.sha, "configuration SHA");
      existingContent = Buffer.from(
        text(existing.content, "configuration content").replace(/\s/gu, ""),
        "base64",
      ).toString("utf8");
    } catch (error) {
      if (status(error) !== 404) {
        throw error;
      }
    }
    if (existingContent === content) {
      return;
    }
    const parameters: Record<string, unknown> = {
      owner: this.#owner,
      repo: this.#repo,
      path,
      message,
      content: Buffer.from(content, "utf8").toString("base64"),
      branch,
    };
    if (existingSha) {
      parameters.sha = existingSha;
    }
    await this.#octokit.request(
      "PUT /repos/{owner}/{repo}/contents/{path}",
      parameters,
    );
  }

  async #upsertPullRequest(
    branch: string,
    base: string,
    title: string,
    body: string,
  ): Promise<string> {
    const response = await this.#octokit.request(
      "GET /repos/{owner}/{repo}/pulls",
      {
        owner: this.#owner,
        repo: this.#repo,
        state: "open",
        head: `${this.#owner}:${branch}`,
        base,
        per_page: 100,
      },
    );
    const pullRequests = array(response.data, "pull requests");
    const existingValue = pullRequests[0];
    if (existingValue !== undefined) {
      const existing = object(existingValue, "pull request");
      const pullNumber = number(existing.number, "pull request number");
      const updated = await this.#octokit.request(
        "PATCH /repos/{owner}/{repo}/pulls/{pull_number}",
        {
          owner: this.#owner,
          repo: this.#repo,
          pull_number: pullNumber,
          title,
          body,
          base,
        },
      );
      return text(
        object(updated.data, "updated pull request").html_url,
        "pull request URL",
      );
    }
    const created = await this.#octokit.request(
      "POST /repos/{owner}/{repo}/pulls",
      {
        owner: this.#owner,
        repo: this.#repo,
        title,
        body,
        head: branch,
        base,
      },
    );
    return text(
      object(created.data, "created pull request").html_url,
      "pull request URL",
    );
  }
}

export function applicationIdentity(application: Application): string {
  return `${application.metadata.name}/${application.environment}`;
}
