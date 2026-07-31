# Central GitHub Web Application Platform Architecture

## 1. Purpose and scope

This repository defines a centrally governed Azure platform for GitHub-integrated web applications. Repository owners select an approved runtime and data policy; the platform team owns the implementation, identity, network, and deployment controls.

Supported policy choices are:

- Hosting: Azure App Service or Azure Container Apps, subject to platform policy.
- Ingress: private-only or controlled public.
- Fabric data mode: `none`, `readOnly`, or `writeBack`.

The platform deploys only reviewed Bicep modules and approved application artifacts. A repository request is declarative input to those modules, not permission to execute repository-supplied Bicep, Terraform, scripts, workflow expressions, or arbitrary deployment commands.

## 2. Architecture principles

1. **Secure by default:** private ingress, no Fabric access, managed identity, deny-by-default authorization, and production approval are defaults.
2. **Policy before provisioning:** choices are validated against an allow-listed schema and enterprise policy.
3. **Separation of duties:** repository owners request; central workflows validate and deploy; Azure and Fabric administrators approve privileged prerequisites.
4. **Least privilege:** separate identities by environment, runtime, and deployment scope.
5. **Replaceable runtimes:** applications consume stable identity, networking, secrets, telemetry, and data contracts regardless of App Service or Container Apps.
6. **Auditable changes:** every request, validation, approval, deployment, and policy exception is attributable and retained.
7. **Safe design derivation:** authorized web references are converted into reviewed, attributable tokens and cues rather than copied implementation or content.
8. **Structured visualization:** generated charts use reusable renderers and validated option/data contracts.

## 3. Logical architecture

```text
GitHub repository owner
  |
  | reviewed platform request
  v
Central GitHub App + central GitHub Actions workflows
  |  OIDC federation (no stored Azure client secret)
  v
Azure deployment identity
  |
  | approved Bicep modules only
  v
Environment subscription / resource groups
  |
  +-- Azure Front Door Premium + WAF (controlled-public mode only)
  |       |
  |       +-- Private Link to approved origin
  |
  +-- App Service and/or Azure Container Apps
  |       |
  |       +-- managed identity
  |       +-- private outbound paths and private DNS
  |
  +-- Key Vault, monitoring, diagnostic settings
  |
  +-- private connectivity to supported dependencies
          |
          +-- optional Microsoft Fabric SQL access
```

Management-plane deployment remains through Azure Resource Manager using GitHub Actions OIDC. Application data-plane traffic does not traverse the deployment identity.

## 4. Repository-owner policy contract

The central platform exposes a versioned, machine-validated request with bounded values such as:

| Field | Allowed values | Secure default |
|---|---|---|
| `hosting.platform` | `appService`, `containerApps` | No implicit value; explicit choice required |
| `ingress.mode` | `privateOnly`, `controlledPublic` | `privateOnly` |
| `fabricMode` | `none`, `readOnly`, `writeBack` | `none` |
| `environment` | enterprise-approved names | non-production first |
| `egressProfile` | named allow-listed profile | restrictive platform profile |

Owners cannot provide Azure resource IDs, role definition IDs, network prefixes, commands, module URLs, Bicep paths, workflow paths, or free-form identity claims unless a central allow-list explicitly maps the value. Unknown properties fail validation.

## 5. Runtime patterns

### 5.1 Azure App Service

- Use a dedicated plan and supported SKU appropriate to the environment.
- Disable or tightly restrict public network access.
- Use a private endpoint for inbound private access.
- Use regional virtual network integration for outbound access; inbound private endpoints and outbound integration use different subnets.
- Use managed identity for Azure dependencies and Key Vault references where supported.
- Disable FTP/basic publishing credentials and require current TLS.
- Treat deployment slots as separate origins and identities where their permissions differ.

### 5.2 Azure Container Apps

- Use a managed environment and supported workload profile selected by central policy.
- Use internal ingress/private endpoint capabilities for private-only service exposure.
- Disable public network access when the selected topology supports it.
- Use managed identity and centrally approved container registries and images.
- Pin deployable images by immutable digest. Tags alone are not a production provenance boundary.
- Configure revision mode, health probes, scaling limits, and minimum replicas through approved profiles.

Container Apps networking and private endpoint features vary by environment type, workload profile, and region. The Bicep module must fail closed when the requested combination is unsupported rather than silently enabling public ingress.

## 6. Ingress patterns

### 6.1 Private-only

Private-only is the default:

- No internet-facing application endpoint is intentionally exposed.
- App Service uses a private endpoint; Container Apps uses an approved internal/private endpoint pattern.
- Consumers connect through enterprise networks, VPN/ExpressRoute, or other approved private paths.
- Private DNS zones are linked only to networks that need resolution.
- The application still enforces authentication and authorization; network location is not identity.

### 6.2 Controlled public

Controlled public ingress uses **Azure Front Door Premium**, not direct public access:

1. Front Door Premium terminates public TLS.
2. A WAF policy is associated with every production domain, using managed rules, an explicit policy mode, rate limiting where appropriate, and narrowly reviewed exclusions.
3. Front Door connects to each supported origin with Private Link.
4. The origin's public network access is disabled when the service and topology support that setting.
5. Origin health endpoints disclose no secrets and are protected from expensive work.
6. Custom domains, certificates, and DNS changes follow central ownership and validation.

Azure Front Door Private Link origin support is service- and scenario-specific. The platform must use a documented supported origin type and region and require approval of the Front Door-created private endpoint connection. If Private Link is unavailable for a requested combination, deployment fails; it must not fall back to an unrestricted public origin.

For an explicitly approved transitional public-origin pattern, the origin must restrict traffic to the Azure Front Door backend service tag and validate the `X-Azure-FDID` header for the expected Front Door instance. This is an exception, not equivalent to Private Link, and requires a recorded expiry.

## 7. Network and DNS topology

Use separate subnets for separate trust and delegation requirements. A representative topology is:

- App Service virtual network integration subnet.
- App Service private endpoint subnet.
- Container Apps infrastructure subnet when required by the selected environment.
- Container Apps private endpoint subnet when applicable.
- Shared private endpoint subnet for other approved PaaS dependencies, subject to scale and policy.
- Private resolver inbound/outbound subnets where Azure DNS Private Resolver is used.
- Optional self-hosted runner subnet; runners are not placed in application subnets.

Delegated subnets are not reused for private endpoints. Network security groups, route tables, service endpoints, and delegations are applied only where supported and required.

Private DNS is part of the deployment, not an operator afterthought. Use the service-specific Azure Private DNS zones documented for each private endpoint, link them to the required virtual networks, and integrate enterprise/on-premises DNS through conditional forwarding or Azure DNS Private Resolver. Validate both name resolution and connection routing from every authorized consumer.

Overlapping address space, forced tunneling, DNS forwarding, and centralized firewall routes are enterprise design inputs and must be resolved before production deployment.

## 8. Fabric data modes

### 8.1 `none`

- No Fabric connection information is issued.
- No Fabric permissions are granted to the runtime identity.
- Fabric network prerequisites are not created solely for this application.

### 8.2 `readOnly`

- Connect to the Fabric SQL **analytics endpoint** associated with the approved Fabric SQL database.
- Treat this endpoint as read-only for application access.
- Grant only the minimum database permissions needed for approved views or stored interfaces.
- Prefer a dedicated application identity and schema/view boundary; do not grant broad workspace roles as a substitute for SQL authorization.

The SQL analytics endpoint is intended for analytical querying of the replicated OneLake representation. Replication is asynchronous, so consumers must tolerate freshness lag and must not use this mode for read-after-write transactional guarantees.

### 8.3 `writeBack`

- Connect to the primary Fabric SQL database SQL connection endpoint, not the SQL analytics endpoint.
- Grant only required `SELECT`, `EXECUTE`, and narrowly scoped data modification permissions.
- Use transactions, idempotency, concurrency handling, and retry behavior appropriate to the application.
- Separate migration/DDL authority from the runtime identity.

`writeBack` is a privileged mode requiring data-owner approval, a recovery/rollback design, retention requirements, and explicit classification of data written to Fabric.

### 8.4 Fabric private connectivity constraints

Fabric private connectivity is not provisioned like a conventional per-database Azure SQL private endpoint. Fabric private links and the option to block public internet access are governed by **tenant-level Fabric settings** and require Fabric tenant administrator coordination. Enabling tenant-level Private Link can affect the entire tenant, and blocking internet access imposes documented limitations on unsupported Fabric items and scenarios.

Consequently:

- A repository owner cannot enable Fabric Private Link through this platform request.
- The platform must detect or require attestation that the tenant-level prerequisite, DNS, region, capacity, workspace, and item combination is supported.
- Private connectivity must be tested for both the Fabric SQL database endpoint and SQL analytics endpoint actually used.
- Do not claim workspace- or database-level network isolation when only tenant-level Fabric controls are in effect.
- If the enterprise cannot accept the tenant-wide impact or a required Fabric capability is unsupported with blocked internet access, Fabric mode must remain `none` or use an explicitly approved controlled connectivity pattern.
- Current Fabric limitations must be revalidated against Microsoft documentation before production rollout; unsupported combinations fail closed.

## 9. Infrastructure as code and deployment

- Bicep is the sole infrastructure definition language for this platform.
- Modules are versioned, reviewed, linted, and published from central trusted sources.
- Environment parameter files contain identifiers and policy selections, not secrets.
- Deployments run `what-if` and policy validation before mutation.
- Production changes require environment protection rules and designated reviewers.
- Resource locks, deny assignments, and Azure Policy are used where centrally appropriate and tested for operational impact.
- Diagnostic settings, tags, managed identities, private endpoints, DNS links, and role assignments are part of the deployment definition.
- Drift is detected on a schedule; remediation is reviewed rather than blindly applying destructive changes.

Pull-request workflows use read-only permissions and do not receive production deployment authority. Deploy workflows execute only from protected refs/environments after validation and approval.

## 10. Identity and secrets

GitHub Actions authenticates to Azure with GitHub OIDC and Microsoft Entra workload identity federation. Federated credentials use narrowly scoped subject claims tied to the central repository and protected GitHub environment or approved ref.

Use distinct deployment identities for production and non-production, with role assignments at the smallest practical resource group or resource scope. Avoid subscription `Owner`; separate role-assignment authority from ordinary resource deployment where practical.

Application runtimes use managed identities. Secrets that cannot be eliminated are stored in Key Vault, rotated, and never returned in workflow logs or repository outputs.

## 11. Observability and audit

At minimum, retain and correlate:

- GitHub App webhook delivery ID, installation, repository, sender, event, and verified commit.
- Request schema version, normalized policy, validation result, reviewers, and exception record.
- GitHub Actions run, workflow SHA, environment approval, OIDC identity, and artifact digest.
- Azure Activity Log, deployment operation, policy result, role assignment changes, and private endpoint approvals.
- Front Door access/health logs and WAF logs.
- Runtime application, authentication, dependency, and platform logs.
- Fabric connection and database audit evidence available to the enterprise.

Logs must avoid secrets and unnecessary personal or repository content. Central correlation IDs link the GitHub request to Azure deployment and runtime events.

## 12. Enterprise prerequisites

Before onboarding production repositories, the enterprise must provide:

- Azure tenant, management group, subscription, region, quota, and resource provider readiness.
- Azure Policy, naming, tagging, address space, DNS, egress, DDoS, and log-retention standards.
- Front Door Premium, WAF, certificate, custom-domain, and private endpoint approval ownership.
- Microsoft Entra app/workload identity governance and privileged role-assignment process.
- GitHub Enterprise organization controls, protected environments, required reviewers, allowed actions, and GitHub App approval.
- Trusted artifact/container registries, signing/provenance policy, and vulnerability scanning.
- Fabric capacity/workspace/database, tenant admin, data owner, identity, and private connectivity decisions for non-`none` modes.
- SIEM integration, incident response, backup/recovery, business continuity, and cost ownership.

## 13. Decision records required

Record architecture decisions for:

- Runtime selection and any dual-runtime routing.
- Ingress mode and exceptions.
- Network address spaces, DNS forwarding, and egress.
- Fabric mode, freshness expectations, and tenant-level private connectivity impact.
- Identity and role boundaries.
- Log retention and data residency.
- Availability objectives, regional strategy, backup, and disaster recovery.

## 14. Design intelligence and visualization architecture

Design collection is a separate, low-privilege service:

```text
authorized request → URL/scope policy → SSRF-safe fetch queue → sanitizer/parser
  → token/cue normalizer → provenance + similarity safeguards → human review
  → immutable approved design artifact → component generator
```

The fetcher has no application, GitHub, Azure management, or customer credentials. It accepts HTTPS public origins only, resolves each hop through an SSRF policy gateway, honors robots directives, enforces per-origin concurrency/rate/page/byte/time limits, and stores only bounded evidence needed for provenance and review. Sanitization and parsing occur without script execution. Approved artifacts contain normalized semantic tokens and component cues, source references, confidence, artifact digest/version, authorization reference, and reviewer decision. Raw captures have short retention and restricted access; approval withdrawal prevents future generation.

Generated UI code consumes the approved artifact through a theme contract. It does not import remote page code or assets. Similarity checks and reviewer controls prevent replication of copyrighted expression, trademarks, logos, or distinctive trade dress.

For React applications, the visualization layer defaults to Apache ECharts behind reusable components such as `Chart`, `KpiCard`, and `AccessibleChartTable`. Components accept schema-validated structured option objects plus normalized datasets and theme tokens. The wrapper owns lifecycle/disposal, responsive resizing, ARIA configuration, event translation, loading/error/empty states, performance limits, and synchronized table/filter state. Template adapters cover KPI cards, line trends, sorted bars, funnels, heatmaps, scatterplots, and adjacent tables without allowing arbitrary executable formatter code.

## 15. Official references

- [Secure your origin with Private Link in Azure Front Door Premium](https://learn.microsoft.com/azure/frontdoor/private-link)
- [Secure traffic to Azure Front Door origins](https://learn.microsoft.com/azure/frontdoor/origin-security)
- [Azure Web App private endpoint](https://learn.microsoft.com/azure/app-service/networking/private-endpoint)
- [Azure App Service virtual network integration](https://learn.microsoft.com/azure/app-service/overview-vnet-integration)
- [Create a private link to an Azure Container App with Azure Front Door](https://learn.microsoft.com/azure/container-apps/how-to-integrate-with-azure-front-door)
- [Azure Container Apps networking](https://learn.microsoft.com/azure/container-apps/networking)
- [GitHub Actions authentication with Azure](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect)
- [Bicep what-if operation](https://learn.microsoft.com/azure/azure-resource-manager/bicep/deploy-what-if)
- [SQL database in Microsoft Fabric overview](https://learn.microsoft.com/fabric/database/sql/overview)
- [Connect to a SQL database in Microsoft Fabric](https://learn.microsoft.com/fabric/database/sql/connect)
- [SQL database in Microsoft Fabric limitations](https://learn.microsoft.com/fabric/database/sql/limitations)
- [Set up and use tenant-level private links in Fabric](https://learn.microsoft.com/fabric/security/security-private-links-use)
- [Connect agents to Microsoft Fabric with Fabric IQ (preview)](https://learn.microsoft.com/azure/foundry/agents/how-to/tools/fabric-iq)
- [Microsoft Fabric Embed (preview)](https://learn.microsoft.com/fabric/embed/what-is-fabric-embed)
- [Fabric Extensibility Toolkit manifest overview](https://learn.microsoft.com/fabric/extensibility-toolkit/manifest-overview)

## 16. Agentic data workspace architecture

```text
React workspace
  ├─ conversation/session state
  ├─ dataset/profile explorer
  ├─ analysis-plan approval
  ├─ ECharts proposal editor (accept/edit/reject)
  └─ live React dashboard composer/preview
          |
          v
Python FastAPI orchestration boundary
  ├─ upload quarantine + XLSX/CSV/JSON/JSONL parser
  ├─ profiler and bounded analysis tools
  ├─ agent planner/clarification loop
  ├─ provenance and approval ledger
  └─ Fabric connection adapter
       ├─ published Data Agent / Fabric IQ (delegated OBO)
       ├─ Fabric Embed configuration for browser rendering
       └─ Extensibility Toolkit manifest/workload integration
```

The FastAPI boundary owns authentication, session/dataset authorization, upload limits, parsing isolation, typed tool dispatch, query/compute budgets, redaction, and provenance. The model never receives a direct database credential or arbitrary code-execution tool. Dataframes and query results are scoped to the active dataset versions; cross-session caches must be authorization-aware.

The frontend-composition pipeline is:

`uploaded dataset + profile → layout/component proposal → live React preview → accept/edit/reject → approved proposal digest → deterministic React files + manifest in configuration PR`

The proposal contract covers page regions, responsive behavior, component parent/child relationships, filters, KPI definitions, chart proposal references, tables, data bindings, accessibility, and preview states. Generation uses allowlisted templates and stable ordering/formatting; it cannot write outside the generated frontend path or modify hand-authored files. The configuration PR is the first persistent code output.

Visualization output is data, not code: a versioned proposal contains rationale, field/aggregation/filter mappings, accessibility text, provenance, and a schema-validated Apache ECharts option object. Function-valued formatters, HTML injection, remote scripts, and arbitrary URLs are prohibited. Rendering occurs only after the user accepts or edits the proposal.

Fabric IQ calls use the signed-in user's delegated identity and Fabric permissions. A workspace-private-link data agent needs its workspace-specific endpoint and dedicated connection; tenant private link has tenant-wide impact; Power BI semantic-model IQ endpoints are public-only. Fabric Embed is browser-side delegated embedding, currently limited to Real-Time Dashboards, and is not a replacement for Fabric IQ. An Extensibility Toolkit workload is hosted by the application owner and rendered by Fabric in an iframe; its manifest declares identity, routes, permissions, capabilities, and item types, while its own ingress/egress remains an application responsibility.
