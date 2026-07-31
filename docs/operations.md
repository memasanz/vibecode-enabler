# Delivery platform operations specification

## Scope and operating model

This document defines operations for the request-to-deployment control plane:

`guided web app → GitHub App → structured issue → generated config PR → validation/approval → GitHub Actions OIDC/Bicep deployment → status feedback`

The system is a declarative delivery service, not a general-purpose cloud console. Git and the merged configuration are the desired-state record; Azure is the deployed-state record; the request issue is the intent and audit record.

## Control-plane boundaries

| Component | Reads | Writes | Boundary |
|---|---|---|---|
| Web app | Request status, repository eligibility, catalog metadata | Draft request and explicit submission | Does not deploy directly. |
| GitHub App | Installation/repository metadata, issues, PR/check state | Structured issue, generated branch/PR, status comments/checks | Uses installation tokens and least-privilege repository selection. |
| Generator/validator | Issue payload, templates, policy, repository config | Generated config and check results | Does not use Azure deployment credentials. |
| Deployment workflows | Approved config, Bicep, Azure current state | GitHub deployment status and Azure resources | Runs only from trusted refs with protected environments and OIDC. |
| Status service | GitHub and deployment events | Correlated status projection | Must tolerate delayed/duplicate events. |

Read-only operations are labeled **Inspect** and cannot alter GitHub or Azure state. Operations labeled **Create**, **Update**, **Deploy**, **Delete**, or **Reconcile** are writeback and require displayed scope, target, and authorization. Secrets, tokens, connection strings, and sensitive data must not be placed in issues, PRs, workflow outputs, or routine telemetry.

## Request and state contract

Every request has:

- immutable `requestId`;
- schema version and template version;
- repository, app, owner, and cost-center references;
- target subscription/landing zone, region, and environments;
- workload, network exposure, identity, data classification, and integration declarations;
- SLO/support profile and lifecycle policy;
- normalized content hash and correlation ID.

The issue form is a manual fallback. Its labels map to the web payload, but automation remains responsible for normalization and conditional validation. Unknown schema versions fail closed with migration guidance.

State transitions are monotonic where possible. Event consumers are idempotent and handle duplicate, delayed, or out-of-order webhooks. The current state is computed from durable events; comments are feedback, not the state database.

## Identity, authorization, and protected environments

- Use a GitHub App rather than user personal access tokens.
- Separate GitHub App writeback identity, workflow identity, and Azure runtime identities.
- Use GitHub Actions OIDC federation for Azure; do not store client secrets.
- Scope each federated credential to the expected organization, repository, workflow/ref, and GitHub environment subject.
- Use separate Azure identities per trust boundary and preferably per environment.
- Grant the narrowest Azure role at the narrowest resource scope.
- Protect workflow and Bicep paths with CODEOWNERS and branch protection.
- Production and other sensitive targets must use protected GitHub environments with required reviewers, restricted deployment branches/tags, environment-scoped variables/secrets, and optional wait timers.
- Approval is bound to commit SHA, environment, what-if result, and configuration hash. A changed commit or expired plan requires reapproval.
- Break-glass access is time-bound, audited, independently approved, and followed by drift reconciliation.

Production approval must be independent of the requesting automation identity. Policy exceptions identify approver, rationale, scope, expiration, and compensating control.

## Validation stages

1. **Schema:** required fields, enums, formats, payload version, and stable identifiers.
2. **Repository:** installation scope, trusted default branch, ownership, and allowed source.
3. **Template:** supported catalog entry and pinned version.
4. **Security/policy:** identity, network exposure, data classification, region, tags, allowed SKUs, and deny policies.
5. **Bicep:** format/lint/build and module integrity.
6. **Preview:** Azure validation and what-if using the target environment.
7. **Operational readiness:** owner, support profile, alerts, dashboard, rollback, backup/restore where applicable, and decommission policy.

Validation is read-only. Preview permissions are separated from apply permissions when Azure scope permits. Destructive, replacement, privilege-expanding, public-exposure, or data-retention changes receive prominent output and additional approval.

## Idempotency and retries

- Use `requestId + environment` as the logical deployment key.
- Use the normalized configuration hash as the operation idempotency key.
- Derive issue lookup, branch, PR, deployment name, resource names, and status check names deterministically.
- Use declarative Bicep and avoid non-idempotent scripts. Where a script is unavoidable, it must detect completed work and persist a safe checkpoint.
- Record external write receipts before acknowledging success.
- Retry transient API throttling, network failures, and provider conflicts with bounded exponential backoff and jitter.
- Do not retry validation, authorization, quota, or policy failures without a changed input or operator decision.
- A retry after uncertain completion first reads actual state and reconciles; it does not blindly repeat writes.

## Concurrency

Use GitHub Actions concurrency keyed by application/request and environment. Validation for different commits may run concurrently, but deployment apply is serialized per target.

- A queued superseded validation may be canceled.
- A deployment waiting for approval may be replaced only after invalidating its approval and preview.
- Once apply begins, do not cancel merely because a newer commit exists. Complete, verify, then deploy the newer desired state.
- Decommissioning takes an exclusive lock across all environments and blocks ordinary deployments.
- Lock acquisition and release are observable; stale locks have a documented, audited recovery path.

## Drift management

Run drift detection on a schedule and before deployment using Bicep what-if plus policy/resource inventory as appropriate.

Classify drift:

- **Expected:** provider-computed or approved externally managed properties; suppress through reviewed rules.
- **Low risk:** tag or diagnostic-setting divergence that policy explicitly permits automatic reconciliation.
- **Material:** configuration, identity, networking, SKU, policy, or resource changes; open/update a drift issue or generated PR.
- **Critical:** public exposure, privilege escalation, disabled controls, deletion, or evidence of compromise; alert immediately and follow incident response.

Do not silently overwrite material production drift. Preserve evidence, identify the likely change source, and require an approved reconciliation direction: accept into Git, restore desired state, or document an exception.

## Rollout, verification, and rollback

Deploy in ordered rings: validation, development/test, staging, then production. Environment promotion uses the same immutable configuration/template artifacts. Production uses a protected environment and may apply maintenance-window constraints.

Post-deployment verification checks resource provisioning state, policy compliance, application health endpoint where available, telemetry flow, and critical dependency reachability. A deployment is not successful until verification completes.

Prefer forward fixes. The rollback mechanism redeploys the last known-good approved configuration by immutable commit and template versions. It must:

1. preview rollback changes;
2. obtain approval for destructive/replacement effects;
3. apply under the same environment lock;
4. verify health and policy;
5. update the issue, PR/deployment, and incident record.

Infrastructure rollback does not guarantee application or data rollback. Database/schema, data restoration, DNS, identity, and secret changes require explicit workload runbooks. If automatic rollback is supported for a profile, its trigger and maximum blast radius must be documented and tested.

## Observability and audit

Propagate a correlation ID across web request, GitHub issue, PR, check run, workflow run, GitHub deployment, Azure deployment name, and telemetry. Capture:

- request and deployment counts, latency, queue/approval time, success rate, retry rate, and rollback rate;
- webhook delivery failures and lag;
- validation failures by category;
- OIDC/authentication and authorization failures;
- drift age and severity;
- template/version adoption;
- environment lock contention;
- status-projection lag;
- decommission backlog and orphan-resource findings.

Logs are structured, access-controlled, retention-governed, and scrubbed of secrets and sensitive payload fields. Audit records include actor/identity, action, target, timestamp, source commit/configuration hash, approval evidence, and result. Dashboards separate platform health from individual application health.

Alert on customer-impacting availability, stuck deployments, status desynchronization, critical drift, elevated failure rates, and expiring credentials/certificates or exceptions. Alerts must have a runbook, severity, owning team, and escalation route.

## SLO profiles

Profiles are selected per request; exact targets may be tightened by service policy.

| Profile | Intended use | Platform request/deploy objective | Workload expectations |
|---|---|---|---|
| Sandbox | Experiments, no production data | 95% of valid non-prod requests reach deploy start within 1 business day; best-effort recovery | Business-hours support, no HA commitment, short retention/expiry. |
| Standard | Typical internal or customer-facing production | 99.5% monthly delivery control-plane availability; 95% of valid automated validations complete within 15 minutes; production response during support hours | Defined owner/on-call route, health telemetry, tested rollback, backup where stateful. |
| Critical | Business-critical production | 99.9% monthly delivery control-plane availability; 95% of valid automated validations complete within 10 minutes; 24x7 severity-1 escalation | Zone/region resiliency as approved, tested recovery, documented RTO/RPO, continuous monitoring. |

Approval wait time, planned maintenance, user correction time, GitHub/Azure provider incidents, and quota waits are reported separately from automation processing latency. SLO selection does not itself make the workload compliant or highly available; templates and application architecture must meet the profile.

Track error budgets and review repeated misses. During budget exhaustion, prioritize reliability work and restrict risky platform changes. Publish incident and maintenance communications through the documented status channel.

## Incident response and support boundaries

Severity is based on impact:

- **Sev 1:** widespread inability to deploy/rollback production, unauthorized change, or critical control failure.
- **Sev 2:** material degradation, multiple blocked deployments, or incorrect status affecting decisions.
- **Sev 3:** single-request failure with workaround.
- **Sev 4:** question, enhancement, or documentation defect.

Platform operations owns the web-to-GitHub handoff, generator/validator, reusable workflows, OIDC configuration guidance, supported Bicep modules, and status projection. Application teams own source code, application telemetry, dependency selection, data correctness, workload-specific recovery, and unsupported custom resources. GitHub, Azure, and third-party outages are escalated to the provider while the platform team communicates impact and workarounds.

Runbooks must cover webhook replay, stuck lock, duplicate issue/PR prevention, OIDC failure, what-if/apply mismatch, partial deployment, rollback, critical drift, status repair, GitHub App key rotation, and provider outage.

## Lifecycle and decommissioning

- Require owner attestation, cost review, and lifecycle review at a policy-defined interval.
- Notify owners before expiration; an expired sandbox may be suspended automatically only under published policy.
- Decommissioning is configuration-driven and produces a reviewed PR and preview.
- Inventory dependencies, consumers, locks, backups, legal/retention requirements, DNS, certificates, identities, role assignments, secrets, and monitoring before deletion.
- Quiesce writes and traffic, revoke integrations, retain/export data, and observe a recovery hold where required.
- Delete in dependency-safe order with protected-environment approval.
- Verify resource, role assignment, DNS, secret, monitoring, and cost cleanup.
- Preserve audit evidence and retained-data locations; mark the request `Decommissioned`.

Orphan detection compares Azure inventory with active approved configurations. Suspected orphans are quarantined and assigned before deletion; production resources are never deleted solely because a repository lookup failed.

## Change management for the platform

Reusable workflows and Bicep modules are versioned. Consumers pin immutable releases. Template changes pass unit/static validation, test-subscription deployment, security review, and staged rollout before broad adoption. Breaking schema changes provide migration tooling and a supported transition period.

Workflow permissions, action SHAs, OIDC subjects, Azure roles, environment rules, and CODEOWNERS are reviewed periodically. Third-party GitHub Actions are pinned to full commit SHAs and admitted through an allowlist.

## Design-intelligence and chart operations

- Queue authorized crawl jobs by request/artifact ID and origin. Enforce global and per-origin concurrency, policy rate/page/byte/time ceilings, robots cache expiry, bounded retries, cancellation, and dead-letter review.
- Monitor authorization failures, robots denials, throttling, SSRF blocks, redirect/scope violations, sanitizer failures, malware findings, raw-capture retention, artifact review age, and similarity/copyright/trademark flags. Never log fetched bodies or credentials.
- Retain authorization, customer confirmation, normalized artifact, provenance, policy version, reviewer decision, and digests according to audit policy. Keep raw captures only for the shortest approved review window, then verifiably delete them.
- Revoke artifacts and stop queued/future collection when authorization is withdrawn, the source changes materially, or review expires. Regeneration requires the current approved artifact and records its version.
- Validate chart templates with representative small, empty, error, dense, and large datasets. Track render time, interaction latency, memory, resize behavior, accessibility checks, theme contrast, table equivalence, and ECharts dependency/security updates.
- Runbooks cover crawl abuse/complaint, accidental private-address attempt, robots change, protected-asset finding, authorization withdrawal, artifact rejection, ECharts vulnerability, performance regression, and chart/table mismatch.

## Agentic data workspace operations

- Track session creation/resume/expiry, upload scan and parse outcomes, profiling latency, clarification turns, plan approval time, tool execution latency, proposal decisions, export/write approvals, provenance completeness, and deletion completion.
- Bound uploads, rows, columns, JSON depth, profiling samples, joins, query duration, memory, tokens, concurrent tool calls, proposal size, and ECharts series/data points. Return partial/profile-quality warnings instead of silently sampling.
- Persist durable session/dataset/plan/proposal state separately from transient model context. Idempotency keys cover upload finalization, profile generation, plan execution, proposal versioning, and export.
- Track frontend proposal/preview versions, preview health and accessibility checks, approval decisions, generation input digest, generated file manifest/digests, configuration PR path, and byte-for-byte regeneration results.
- Preview uses bounded sanitized fixtures and tests responsive, loading, empty, error, filter, KPI, chart, and table states. Determinism verification regenerates in a clean workspace and compares file paths and bytes before the PR is marked valid.
- Runbooks cover malicious or malformed uploads, prompt injection, parser exhaustion, incorrect type inference, ambiguous joins, stale Fabric authorization, revoked consent, unpublished Data Agent, private-link DNS/routing failure, preview API change, proposal/chart mismatch, provenance gaps, and privacy deletion.
- Preview Fabric connections have an owner, review/expiry date, feature flag, current prerequisite check, and tested disable/fallback path. Do not advertise an SLO inherited from a preview dependency.
