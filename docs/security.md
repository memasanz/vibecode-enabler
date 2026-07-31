# Security Specification

## 1. Security objectives

The platform must:

- Prevent repository content or contributors from obtaining unapproved Azure or Fabric privileges.
- Expose applications only through approved private paths or Azure Front Door Premium with WAF and Private Link.
- Prevent deployment of arbitrary infrastructure or untrusted artifacts.
- Minimize and separate GitHub, Azure, runtime, and Fabric permissions.
- Produce immutable, attributable evidence for every control-plane change.
- Fail closed when policy, identity, network, region, or product support cannot be proven.

## 2. Trust boundaries

Trust boundaries exist between:

1. Repository contributors and repository administrators.
2. A repository and the central GitHub App.
3. GitHub webhook delivery and the platform control plane.
4. Pull-request validation and privileged deployment workflows.
5. GitHub OIDC and Microsoft Entra token issuance.
6. Azure deployment identity and application managed identity.
7. Public Front Door edge and private application origin.
8. Application runtime and Fabric data endpoints.
9. Non-production and production environments.
10. Customer-authorized public websites and the design-intelligence fetch service.
11. Untrusted fetched content and the normalized reviewed design artifact.

Repository administrators are not automatically Azure, Fabric, or platform administrators.

## 3. Secure defaults

| Control | Default |
|---|---|
| Ingress | Private-only |
| Fabric | `none` |
| Runtime identity | System- or user-assigned managed identity with no initial data permissions |
| Deployment authentication | GitHub OIDC; no long-lived Azure secret |
| Production deployment | Protected environment plus required reviewers |
| Public origin | Prohibited |
| Infrastructure source | Centrally reviewed Bicep modules only |
| Workflow permissions | Read-only unless a job requires an explicit permission |
| Egress | Approved destinations only |
| WAF | Prevention mode after validated rollout; managed rules and reviewed exclusions |
| Artifact reference | Immutable digest/version |

Exceptions identify owner, rationale, compensating controls, expiry, and reviewer.

## 4. GitHub App threat model

### 4.1 Threats and required controls

| Threat | Required controls |
|---|---|
| Forged webhook | Verify the GitHub webhook signature over the raw body with the current secret using constant-time comparison; reject missing/invalid signatures before parsing privileged fields. |
| Replay or duplicate delivery | Record delivery IDs, enforce idempotency, bound acceptable event age where practical, and make repeated processing harmless. |
| Confused deputy across installations | Derive installation and repository from verified event data, verify the installation has access, and bind every operation to that repository's approved configuration. Never accept caller-supplied installation IDs as authority. |
| Excessive GitHub App access | Request only required repository and organization permissions and subscribe only to required events. Prefer per-repository installation over all-repository access. |
| Installation-token theft | Mint short-lived installation tokens only when needed, keep them in memory, redact logs, and never persist them in issues, artifacts, caches, or workflow outputs. |
| Malicious pull request | Treat repository files, metadata, branch names, labels, issue text, and workflow outputs as untrusted input. Validation jobs receive no deployment credentials and no write token. |
| Workflow substitution | Invoke reusable workflows by immutable commit SHA or trusted protected ref; protect central workflow and action source; restrict third-party actions. |
| Command/template injection | Never concatenate repository-controlled values into shells, Azure CLI commands, expressions, SQL, resource IDs, or templates. Use typed APIs and allow-listed mappings. |
| Unauthorized policy change | Require CODEOWNERS/branch protection or equivalent central review for the platform request and evaluate the configuration from the reviewed commit SHA. |
| App credential compromise | Store the GitHub App private key and webhook secret in an approved secret store, restrict access, rotate them, and support rapid revocation. |
| Webhook denial of service | Enforce body limits, timeouts, rate limits, queue bounds, deduplication, backpressure, and safe retry/dead-letter handling. |
| Data leakage through API/logs | Minimize requested GitHub content, redact tokens and secrets, classify payload fields, and apply retention limits. |

### 4.2 Authorization sequence

Before creating a deployment request, the control plane must:

1. Verify webhook authenticity and event type.
2. Resolve the GitHub App installation from verified data.
3. Confirm repository identity, installation access, and repository onboarding status.
4. Read configuration from the exact reviewed commit.
5. Validate it against a versioned strict schema.
6. Normalize values through central allow-lists.
7. evaluate enterprise policy and requester authorization.
8. Create an immutable request record and correlation ID.
9. Require any environment/data-owner approvals.
10. Dispatch only a central, trusted deployment workflow.

## 5. GitHub Actions security

- Set top-level `permissions: {}` and grant the minimum permissions per job.
- Grant `id-token: write` only to the job that performs Azure authentication.
- Grant `contents: read` unless a specific reviewed operation needs more.
- Do not use `pull_request_target` to execute code from an untrusted pull request.
- Do not expose privileged credentials to forked or untrusted pull-request jobs.
- Pin third-party actions to full commit SHAs and use an enterprise allow-list.
- Protect production environments with reviewers, branch/tag rules, and no self-review where supported by policy.
- Build once and promote the same signed/attested artifact; do not rebuild mutable source independently for production.
- Retain workflow SHA, source SHA, artifact digest, approvals, and deployment result.
- Treat caches and artifacts crossing trust levels as untrusted; use scoped keys, retention, attestations, and malware/vulnerability controls.
- Masking is not a substitute for avoiding secrets in command arguments or outputs.

## 6. OIDC and Azure authorization

GitHub Actions uses Microsoft Entra workload identity federation:

- Federated credential subject and audience are exact and narrow.
- Production trusts the central repository's protected GitHub environment, not arbitrary branches or pull requests.
- Non-production and production use separate Entra applications/service principals or managed identities.
- Token issuance and Azure sign-ins are monitored.
- Role assignments are at the smallest practical scope and use built-in or centrally reviewed custom roles.
- Deployment identities do not receive application data-plane permissions unless unavoidable and documented.
- Ordinary deployment does not receive `Owner`, `User Access Administrator`, broad Key Vault administration, or unrestricted Fabric administration.
- Privileged role assignment is performed by a separately approved identity/workflow.

Changing a workflow file, environment rule, federated credential, or central Bicep module is a privileged control-plane change.

## 7. No arbitrary infrastructure execution

The platform must never:

- Execute repository-supplied Bicep, ARM JSON, Terraform, Pulumi, scripts, containers, composite actions, or workflow files with deployment authority.
- Accept a module URL/path, command, Azure role, policy exemption, resource type, resource ID, subnet, or DNS zone directly from a repository request.
- Evaluate free-form strings as GitHub expressions, shell fragments, SQL, JSON patches, or template language.
- Download executable deployment content from an untrusted repository or mutable URL.
- Allow a repository-owned workflow to assume the central production deployment identity.

Instead, a strict request schema maps bounded values to centrally owned, versioned Bicep modules. Modules and deployment actions are pinned, reviewed, scanned, and promoted through the central software supply chain. Validation rejects unknown properties, invalid combinations, excessive sizes, Unicode ambiguity where relevant, and references outside approved catalogs.

`what-if` is a review aid, not a security boundary. Azure Policy, role scope, resource locks where appropriate, module review, and post-deployment verification remain mandatory.

## 8. Network security

### 8.1 Inbound

- Private-only applications have no intentional internet path.
- Controlled-public applications accept internet traffic only at Azure Front Door Premium.
- Production Front Door endpoints have an associated WAF policy and logging.
- Origins use Front Door Private Link where documented and supported.
- Private endpoint connections require explicit approval by the correct resource owner.
- Public network access on origins is disabled when supported.
- No automatic fallback to a public origin is allowed.
- Host headers, origin certificates, health probes, and custom domains are explicitly configured and validated.

If a time-bounded exception uses a public App Service origin, restrict it to the `AzureFrontDoor.Backend` service tag and the expected `X-Azure-FDID`. Header validation without source restriction is insufficient.

### 8.2 Subnets and DNS

- Separate delegated runtime integration/infrastructure subnets from private endpoint subnets.
- Apply least-privilege NSGs and routes only where the service supports them.
- Prohibit unreviewed peering, public IPs, and route-table changes.
- Use service-specific private DNS zones and controlled virtual-network links.
- Test resolution from workloads and authorized clients; a private endpoint without correct DNS does not meet the control.
- Central DNS forwarding must not create public-resolution bypasses or split-brain ambiguity.

### 8.3 Outbound

- Document every required destination and protocol.
- Route through enterprise egress controls when required.
- Prevent metadata-service abuse and SSRF from reaching unauthorized internal endpoints using application validation and available network controls.
- Use TLS validation; do not disable certificate or hostname verification.
- Avoid unrestricted outbound internet access for production workloads.

## 9. Runtime and supply-chain controls

- Use supported runtime/SKU combinations and current platform versions.
- Deploy immutable, scanned artifacts from approved registries.
- Generate provenance/attestations and maintain source-to-artifact traceability.
- Block critical vulnerabilities according to enterprise policy and record exceptions.
- Run as non-root and with a read-only filesystem where the application permits.
- Minimize container capabilities and exposed ports.
- Configure health checks, timeouts, concurrency, scaling ceilings, and request-size limits.
- Keep debug endpoints and verbose errors disabled in production.
- Use managed identity rather than secrets for Azure resources.
- Store unavoidable secrets in Key Vault and rotate them.
- Separate slot/revision identities if their privileges differ.

App Service and Container Apps must meet the same authentication, authorization, logging, data-protection, and dependency-security requirements; platform network isolation does not replace application controls.

## 10. Fabric security

### 10.1 Mode enforcement

- `none`: no credentials, connection strings, SQL users, workspace roles, or network setup are granted.
- `readOnly`: application connects to the SQL analytics endpoint and receives only approved read permissions. The application must account for asynchronous replication/freshness.
- `writeBack`: application connects to the primary Fabric SQL database endpoint and receives narrowly scoped DML/execute permissions. Runtime identity does not receive DDL or security administration.

Database permissions and Fabric workspace roles are distinct control planes. Do not grant broad workspace membership when database-level access is sufficient. Use Microsoft Entra identities and avoid shared SQL credentials.

### 10.2 Private connectivity limitation

Fabric Private Link and blocking internet access are tenant-level administrative controls with tenant-wide consequences and documented unsupported scenarios. They are not repository-controlled, per-application private endpoint switches.

Required controls are:

- Fabric tenant admin and data-owner approval.
- Current support validation for SQL database, SQL analytics endpoint, region, capacity, workspace, client network, and DNS.
- Impact assessment before enabling tenant-level Private Link or `Block Internet Access`.
- Connection tests from the actual App Service/Container Apps network path.
- No representation that a Fabric database is privately isolated unless the tenant setting, endpoint path, DNS, and public-access posture have been verified.
- Fail closed or keep `fabricMode: none` when requirements cannot be met.

Because Fabric capabilities evolve, the production gate must consult current Microsoft documentation and the enterprise tenant configuration rather than relying only on the repository specification.

### 10.3 Data protection

- Classify allowed data and prohibit secrets from application tables.
- Minimize selected columns and written fields.
- Use approved views/procedures to create a stable authorization boundary.
- Define retention, deletion, residency, backup/recovery, and legal requirements.
- Protect logs from query text or parameter values that contain sensitive data.
- For `writeBack`, use idempotency and audit fields and define reconciliation and rollback.

## 11. Least-privilege matrix

| Principal | Permitted purpose | Explicitly excluded |
|---|---|---|
| GitHub App | Read approved configuration/status and dispatch approved orchestration as required | Azure/Fabric credentials; broad organization administration |
| PR validation workflow | Checkout, schema validation, lint/test, `what-if` through a safe broker if approved | Production token, deployment mutation, secrets from protected environments |
| Non-production deploy identity | Deploy approved modules to non-production scope | Production scope and Fabric data access |
| Production deploy identity | Deploy approved modules to named production scope after approval | Broad tenant/subscription administration and application data access |
| Role-assignment identity | Apply approved role assignments | General application deployment or data access |
| Runtime managed identity | Access explicitly approved app dependencies and Fabric database permissions | Azure deployment rights, Key Vault administration, DDL/security administration |
| Human platform operator | Review/operate within assigned role | Shared accounts and standing global privilege |

Access reviews and automated checks remove stale repository onboarding, GitHub App installations, federated credentials, role assignments, private endpoint approvals, and Fabric permissions.

## 12. Auditability and monitoring

Security evidence must answer who requested, who approved, what trusted code ran, which identity was issued, what changed, and what served traffic.

Required evidence includes:

- Verified GitHub delivery ID and normalized event metadata.
- Repository, installation, source SHA, configuration hash, schema/module version, and correlation ID.
- Validation/policy results and exception records.
- Workflow/action SHAs, GitHub environment approvals, OIDC subject, Entra service principal, and Azure sign-in.
- Bicep `what-if`, deployment operations, Azure Activity Log, Azure Policy results, role changes, and private endpoint approvals.
- Artifact digest, signature/attestation, scan result, and deployed runtime revision/slot.
- Front Door, WAF, runtime, identity, dependency, and available Fabric audit logs.

Send logs to enterprise monitoring/SIEM with access control, integrity protection, time synchronization, and retention appropriate to incident response. Alert on failed webhook verification, repeated replays, policy bypass attempts, unusual OIDC issuance, privileged role changes, public network enablement, WAF disablement, private endpoint removal, and Fabric permission changes.

## 13. Security gates

Production deployment is blocked unless:

1. Configuration is valid and references only approved catalog entries.
2. Source and central workflow refs are protected and immutable for the run.
3. Artifact provenance and vulnerability policy pass.
4. Required reviewers approve.
5. OIDC claims match the expected central repository/environment.
6. `what-if` contains no prohibited resource, role, network, or destructive change.
7. Azure Policy and platform validation pass.
8. Private DNS and endpoint prerequisites are satisfied.
9. Controlled-public mode has Front Door Premium, WAF, Private Link, and no unapproved origin bypass.
10. Fabric non-`none` mode has current support validation and required tenant/data-owner approvals.
11. Audit sinks are healthy.

Post-deployment verification confirms effective public access settings, DNS resolution, origin reachability only through approved paths, identity permissions, artifact digest, health, and logging.

## 14. Incident response

The platform must support rapid:

- GitHub App installation suspension and private key/webhook secret rotation.
- Federated credential removal and Entra service principal disablement.
- GitHub environment freeze and workflow/action revocation.
- Managed identity permission removal and secret rotation.
- Front Door route disablement, WAF emergency rule deployment, and origin isolation.
- Fabric permission revocation and write-back suspension.
- Preservation of correlated GitHub, Entra, Azure, Front Door, runtime, and Fabric evidence.

Break-glass access is separately controlled, time-bound, monitored, tested, and reviewed after use.

## 15. Enterprise prerequisites

Security approval requires established owners and procedures for GitHub Enterprise policy, Microsoft Entra workload identities, Azure subscriptions and policy, network/DNS/egress, Front Door/WAF, private endpoint approvals, Key Vault, artifact trust, vulnerability management, logging/SIEM, incident response, Fabric tenant settings, data governance, and privileged access management.

No production onboarding occurs until these prerequisites have named accountable owners.

## 16. Design-intelligence security and legal controls

- The requester must attest customer ownership or written permission, provide an evidence reference where applicable, and explicitly confirm the intended public website scope. Authorization is rechecked before collection and can be revoked.
- Collection is public-only and unauthenticated. The service must not accept credentials, cookies, authorization headers, browser profiles, CAPTCHA bypass, paywall bypass, or content requiring login.
- Honor `robots.txt` and applicable terms; use an identifiable user agent, bounded per-origin concurrency and rate, exponential backoff, page/byte/time ceilings, and immediate stop on denial or scope drift.
- Defend against SSRF on the initial URL and every redirect: HTTPS allowlist, normalized host/path checks, DNS resolution at connection time, IP-range deny rules for loopback/private/link-local/reserved/multicast/metadata ranges, rebinding defenses, controlled ports, and no proxy/header override supplied by the requester.
- Treat responses as hostile. Enforce MIME/size/decompression limits, timeouts, malware scanning where applicable, safe parser settings, and sanitization. Never execute scripts, styles, forms, media, plugins, event handlers, or fetched code in a privileged browser context.
- Store normalized tokens/cues and minimal provenance, not whole-site archives. Raw captures are encrypted, access restricted, short-lived, and excluded from prompts/logs unless explicitly required for approved review.
- Exclude copied HTML/CSS/JavaScript, prose, images, logos, icons, proprietary fonts, and trademarks. Similarity checks and human review detect copyrighted expression, trademark misuse, and imitation of distinctive trade dress. Ambiguous output is rejected or redesigned.
- Only approved artifacts can reach generation. Evidence includes source/scope, authorization and customer confirmation, robots result, fetch policy/version, timestamps, artifact digest, provenance, reviewer, decision, and copyright/trademark disposition.

Visualization generation must prohibit executable JavaScript in option objects, sanitize labels/tooltips and URLs, bound dataset and formatter complexity, and use approved ECharts versions. Accessible tables must apply the same output encoding and data authorization as charts.

## 18. Agentic data workspace security

- Quarantine uploads; enforce extension, MIME, size, decompression, row/column, nesting, encoding, and parser-time limits; malware scan before profiling.
- Treat filenames, headers, cells, JSON keys/values, comments, metadata, query results, and Fabric-agent responses as untrusted data. Instruction-like content must not override system policy, reveal prompts, select tools, expand scope, or bypass approval.
- Use typed, allowlisted read tools with parameterized queries and bounded compute. No general shell, arbitrary Python, dynamic import, executable ECharts formatter, or caller-supplied connection string is permitted.
- Authorize every session, dataset, profile, plan, proposal, export, and provenance record. Recheck authorization at tool execution and download time; never rely only on a UI-hidden control.
- Minimize prompt content and redact/tokenize sensitive values where full values are unnecessary. Encrypt transient data, enforce retention/deletion, prevent cross-user caches, and exclude customer data from model training under the service contract.
- Require explicit plan approval before analysis, proposal approval before rendering/publishing, export approval before download, and data-owner approval before writes. Edits create a new proposal version; rejection prevents execution.
- Live preview runs generated React in an isolated origin/sandbox with no deployment credentials, unrestricted network access, arbitrary packages, dynamic code evaluation, or access to raw sensitive values beyond the authorized sanitized preview dataset.
- React file generation is template/AST based, path allowlisted, dependency allowlisted, and deterministic. Approval is bound to proposal, dataset/profile, template, generator, and lockfile digests; any change invalidates approval. Generated files cannot overwrite hand-authored code or introduce executable ECharts callbacks.
- Provenance records dataset/version/digest, source authorization, filters, joins, aggregations, query or code digest, model/tool version, timestamps, actor, and approval history. Generated claims must link to supporting rows or aggregations without exposing unauthorized values.

Fabric IQ and Fabric Embed use delegated user identity; app-only substitution is forbidden. `DataAgent.Execute.All` and Embed permissions require least-privilege consent governance. A published item and signed-in user access are mandatory. Preview approval must capture the absence of an SLA, potential contract changes, responsible-AI testing, and data-boundary review.

## 17. Official references

- [GitHub Actions authentication with Azure using OIDC](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect)
- [Secure Azure Front Door origins](https://learn.microsoft.com/azure/frontdoor/origin-security)
- [Azure Front Door Premium Private Link](https://learn.microsoft.com/azure/frontdoor/private-link)
- [Azure Web App private endpoints](https://learn.microsoft.com/azure/app-service/networking/private-endpoint)
- [Azure Container Apps networking](https://learn.microsoft.com/azure/container-apps/networking)
- [Azure Container Apps with Azure Front Door Private Link](https://learn.microsoft.com/azure/container-apps/how-to-integrate-with-azure-front-door)
- [Bicep what-if](https://learn.microsoft.com/azure/azure-resource-manager/bicep/deploy-what-if)
- [Microsoft Fabric tenant-level private links](https://learn.microsoft.com/fabric/security/security-private-links-use)
- [SQL database in Microsoft Fabric limitations](https://learn.microsoft.com/fabric/database/sql/limitations)
- [Connect to a SQL database in Microsoft Fabric](https://learn.microsoft.com/fabric/database/sql/connect)
