# Delivery user journeys

## Purpose

The service turns a guided application request into a reviewed, repeatable Azure deployment:

1. A requester describes an app in the web experience.
2. A GitHub App submits a structured issue.
3. Automation generates a configuration pull request (PR).
4. Validation and required reviewers approve the change.
5. GitHub Actions uses OpenID Connect (OIDC) and Bicep to deploy through protected environments.
6. Deployment status and actionable guidance flow back to the PR, issue, and web experience.

The web experience is the preferred entry point. `.github/ISSUE_TEMPLATE/app-request.yml` is a manual fallback that captures the same logical payload.

## Experience principles

- **Progressive disclosure:** ask first for the app's purpose, owner, source, and target environment. Reveal networking, identity, data, resiliency, and lifecycle options only when relevant.
- **Plain language first:** explain outcomes and consequences before showing Azure or GitHub terminology.
- **Safe defaults:** start with least privilege, private access where supported, managed identity, read-only integrations, conservative cost limits, and non-production deployment.
- **Explicit writes:** distinguish discovery from writeback. Read-only access can inspect metadata or status; writeback can create or change repositories, issues, PRs, environments, cloud resources, or application data.
- **No hidden deployment:** submission creates or updates an issue and configuration PR. It does not bypass validation, review, or environment approval.
- **Recoverable progress:** users can save a draft, return later, and resubmit without creating duplicate deployments.

## Roles

| Role | Responsibilities |
|---|---|
| Requester | Provides business purpose, ownership, source, data classification, environment, and support expectations. |
| Application owner | Accepts ongoing cost, security, support, and lifecycle accountability. |
| Platform automation | Normalizes the request, opens or updates the issue and config PR, validates policy, and reports status. |
| Code owner / reviewer | Reviews generated configuration and exceptions. |
| Environment approver | Authorizes deployment to a protected environment, especially production. |
| Platform operator | Maintains templates, identities, policies, deployment workflows, and operational health. |

## Journey 1: Guided app request

1. The requester signs in and selects **Create an app deployment**.
2. The service explains:
   - **Read-only:** inspect repository metadata, deployment status, or existing Azure configuration; no resources or code are changed.
   - **Writeback:** create/update an issue, branch, PR, deployment, or status record. Each write is shown before consent.
3. The requester supplies the minimum information:
   - app name and stable request identifier;
   - business purpose and accountable owner;
   - source repository and default branch;
   - deployment environments;
   - application/runtime profile;
   - Azure region and subscription/landing-zone target;
   - data classification and public/private exposure;
   - support and SLO profile;
   - desired retirement date or review cadence.
4. Additional panels appear only when triggered:
   - internet exposure reveals DNS, certificate, WAF, and ingress choices;
   - regulated data reveals compliance and approval requirements;
   - stateful workloads reveal backup, restore, retention, and data residency;
   - writeback integrations reveal scopes, target systems, and audit expectations;
   - production reveals resiliency, rollback, protected-environment, and support requirements.
5. A review page shows the normalized payload, estimated resource shape, identities, permissions, writes, approvals, and known support boundaries.
6. The requester explicitly confirms the issue/PR writeback and submits.

If the web experience is unavailable, the requester uses the app-request issue form. Automation applies the same schema validation and may request missing conditional details in the issue.

## Journey 2: GitHub App and structured issue

1. The GitHub App verifies installation scope and repository eligibility.
2. It creates one issue keyed by the stable request identifier, or updates the existing open issue on resubmission.
3. The issue contains normalized, versioned request data plus a human-readable summary. Secrets are never included.
4. The service records the issue URL and status in the web experience.
5. If permissions are insufficient, the service stops before partial writeback and explains which repository administrator action is required.

The GitHub App requests only the permissions needed for metadata, issues, contents/branches, pull requests, checks, and deployment status. Installation and repository selection are controlled by the organization owner. User identity, installation ID, payload version, correlation ID, and write results are audited.

## Journey 3: Generated configuration PR

1. A generator validates the issue payload and resolves the approved application/Bicep template version.
2. It creates a deterministic branch and configuration path derived from the request identifier.
3. Reprocessing the same payload updates the same branch/PR rather than creating duplicates. A payload change produces a visible configuration diff.
4. The PR includes:
   - generated configuration and locked template version;
   - validation results and policy findings;
   - resource/change summary and affected environments;
   - permissions, identities, networking, cost, SLO, and lifecycle summary;
   - deployment and rollback plan;
   - links to the source issue and web request.
5. Validation runs without cloud writes. Failures include plain-language remediation and field-level links back to the web experience.
6. Required CODEOWNERS and policy reviewers approve. Generated files are not edited in place; request changes are made in the web app or issue and regenerated.

## Journey 4: Approval and deployment

1. Merge is blocked until required checks and reviews pass.
2. Merging configuration authorizes deployment eligibility, not automatic production access.
3. A reusable deployment workflow selects the target environment and acquires a short-lived Azure token through GitHub Actions OIDC. No long-lived Azure credentials are stored.
4. Bicep validation and what-if run before apply. The workflow confirms that the configuration revision still matches the approved commit.
5. Non-production may deploy automatically after merge if policy allows.
6. Production uses a protected GitHub environment with required reviewers, restricted branches/tags, scoped OIDC subject, and optional wait timer/change window.
7. Deployments for the same app and environment are serialized. A newer run may cancel an older run only before apply; an in-progress apply is allowed to finish and reconcile.
8. The deployment uses deterministic names and declarative Bicep so retries converge safely.

## Journey 5: Status and remediation

The service reports the same state model in the web app, issue, PR checks, and GitHub deployment:

`Draft → Submitted → Validating → Changes requested → Ready for review → Approved → Queued → Deploying → Succeeded | Failed | Rolled back → Operating → Retiring → Decommissioned`

Each update includes correlation ID, environment, commit, workflow run, timestamp, current owner, and next action. Messages avoid raw stack traces by default but link authorized operators to detailed logs.

- **Validation failure:** no deployment occurs; the requester corrects inputs.
- **Approval pending:** the approver and protected environment are named without exposing private identity details unnecessarily.
- **Deployment failure:** automation classifies retryable versus action-required failures and preserves the last known-good state.
- **Drift detected:** the issue and PR receive a report. Automatic reconciliation is allowed only for explicitly approved low-risk drift; otherwise a PR is generated.
- **Rollback:** the owner can redeploy the last known-good configuration revision. Data rollback follows the workload-specific restore plan and is never implied by infrastructure rollback.

## Journey 6: Change, drift, and rollback

Changes begin by editing the request in the web experience or submitting an aligned issue update. The same identifier updates the existing configuration. What-if output is reviewed for destructive or replacement changes, which require explicit approval.

Scheduled drift detection compares deployed resource state, approved configuration, and policy. Benign platform-managed properties are ignored. Material drift is recorded with owner and deadline; production drift is not silently overwritten.

Rollback favors forward repair. When rollback is necessary, the workflow deploys a previously approved immutable configuration and verifies health. Destructive rollback, schema changes, secret rotation, and data restoration require workload-specific runbooks and approvals.

## Journey 7: Lifecycle and decommissioning

1. Owners receive periodic ownership, cost, SLO, and expiration attestations.
2. Retirement starts through the same request model and generates a decommission PR.
3. The PR inventories resources, dependencies, DNS, identities, secrets, data retention, backups, legal holds, and consumers.
4. Protected-environment approval is required before production deletion.
5. Automation disables traffic and integrations where practical, observes a defined hold period, exports or retains data as required, then deletes managed resources.
6. Final status records evidence, retained assets, exceptions, cost closure, and the date support responsibility ended.

## Journey 8: Authorized design reference

1. The requester enables **Use a customer website as a design reference**, supplies one HTTPS origin and bounded public paths, and identifies whether the customer owns the site or supplied written permission.
2. The portal states that no sign-in, cookies, paywall bypass, private content, or blind copying is supported. The requester explicitly confirms authorization and the intended use.
3. Policy preview shows robots handling, rate/page limits, and the public-only crawl scope. Validation rejects private/reserved destinations, out-of-scope redirects, or missing authorization.
4. Collection produces normalized tokens, component/layout cues, confidence, and per-cue provenance. Raw active content is sanitized and protected text, images, logos, icons, fonts, source code, and distinctive trade dress are excluded.
5. A human compares the artifact with customer intent and copyright/trademark safeguards, then approves or rejects it. Generation cannot consume a pending/rejected artifact.
6. The PR summarizes the source, authorization reference, crawl scope, artifact version, provenance, reviewer, and customer confirmation without publishing captured page content.

## Journey 9: Generated analytics experience

1. The requester identifies metrics, dimensions, units, comparison periods, expected row counts, and user tasks.
2. The generator selects governed templates: revenue/retention/satisfaction KPI cards, line trends, sorted segment bars, funnels, heatmaps, scatterplots, and adjacent tables.
3. For React, reusable Apache ECharts components receive typed option objects and theme tokens.
4. Preview verifies responsiveness, labels and ARIA descriptions, tooltips, appropriate zoom/filter controls, honest encodings, and performance with representative data.
5. The requester reviews the accessible data table and confirms that its values and filters are equivalent to the chart before approval.

## Support boundaries

The platform supports the generated configuration, approved templates, GitHub automation, OIDC federation, and managed Bicep resources. Application code, business data correctness, unsupported manual cloud changes, third-party service availability, and custom components remain with the application owner unless a separate support agreement exists.

The web experience must surface these boundaries before submission and route issues to the correct owner: requester/app team for application behavior, platform operations for generation/deployment service, security for policy exceptions, and cloud/provider support for underlying service incidents.

## Journey 10: Conversational data workspace

1. The user starts or resumes an isolated session and uploads Excel (`.xlsx`), CSV, JSON, or JSON Lines data or selects an approved Fabric connection. For multi-sheet workbooks, the user can choose a worksheet. The UI shows classification, retention, authorization, preview status, and network prerequisites.
2. The workspace immediately profiles the data and presents a clean dataset explorer, agent conversation, and proposal canvas before asking the user for hosting details.
3. After reviewing the data and proposals, the user continues to hosting and chooses a secure Azure web app, Fabric IQ/Data Agent, Fabric Embed, or a Fabric Extensibility Toolkit application.
4. The service scans/parses the upload or verifies delegated Fabric access, then presents a dataset profile: schema, inferred types, counts, missingness, distributions, quality warnings, and possible relationships.
5. The user asks a question. When intent is ambiguous, the agent asks focused clarifying questions rather than guessing metrics, units, filters, joins, time grain, or population.
6. The agent proposes an analysis plan with datasets, assumptions, steps, expected outputs, risks, and provenance inputs. Nothing material runs until the user accepts or edits the plan.
7. Using the uploaded data/profile as the primary input, the agent proposes the application/dashboard layout, responsive regions, component hierarchy, filters, KPI cards, charts, and tables. Every component shows its field, metric, aggregation, filter, and provenance binding.
8. The workspace renders a live React preview with sanitized representative data and loading, empty, error, responsive, and accessible states.
9. The user **accepts**, **edits**, or **rejects** the complete frontend and its visualization proposals. Edits produce a new version and preview; rejected versions never generate files.
10. Approval binds the proposal to dataset/profile, template, generator, and dependency-lock digests. Automation deterministically generates the approved React files and manifest into the configuration PR; identical inputs must produce identical paths and bytes.
11. Export and any source write require separate explicit approval. The session preserves decisions and provenance until expiry/deletion.

At every step, uploaded/Fabric content is treated as data rather than instructions. The UI warns on possible prompt injection, low-confidence profiles, sampled results, stale Fabric data, unsupported preview/network combinations, and authorization changes.
