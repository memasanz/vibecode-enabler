# Product specification: Secure Vibe Coding Platform

## 1. Summary

The Secure Vibe Coding Platform enables a developer with limited cloud expertise to deploy a web application into an approved Azure environment without choosing unsafe network, identity, data, or resource settings.

The product is a central GitHub repository and a guided web application. The web application collects intent, creates a structured GitHub issue, and initiates a configuration pull request. Repository policy, human approvals, and automated validation determine whether the application can be deployed. Approved changes are deployed with GitHub Actions, OIDC federation, Azure CLI, and Bicep.

## 2. Problem

Rapid application development often leaves developers responsible for choices they are not equipped to evaluate:

- whether an application should be reachable from the internet;
- whether App Service or Container Apps is appropriate;
- how private endpoints and virtual network integration differ;
- whether data access is read-only or requires writeback;
- how to authenticate to Fabric SQL without passwords;
- what resource sizes are responsible for a development workload;
- which approvals and operational ownership are required.

Unstructured self-service creates inconsistent infrastructure, excessive privilege, public exposure, long-lived credentials, idle resources, and applications with no accountable owner. A platform team can reduce those risks by turning architectural decisions into constrained product choices.

## 3. Vision

Let a developer describe the application in plain language and receive a secure, reviewable, supportable Azure deployment path with the least infrastructure and data privilege necessary.

## 4. Goals

1. Guide users to an appropriate hosting, ingress, and data-access model.
2. Keep application origins private for both private-only and controlled-public applications.
3. Allow repository owners to control which deployment choices are available.
4. Provide passwordless CI/CD and application identity wherever supported.
5. Make writeback an explicit, justified, and approved capability.
6. Provide predictable resource profiles, cost signals, ownership, and expiration controls.
7. Produce an auditable issue, pull request, approval, deployment, and lifecycle history.
8. Support many independently owned applications from one governed platform repository.
9. Generate cohesive components from authorized customer design references without copying source pages or protected assets.
10. Generate accessible, performant data visualizations from governed templates and structured data.
11. Provide a Cursor-like data workspace that turns uploaded or governed data into explainable, approval-gated analysis without silently executing agent proposals.

## 5. Non-goals

- A general-purpose cloud management portal.
- Execution of arbitrary user-authored Bicep, Terraform, workflow YAML, or shell commands.
- Support for arbitrary Azure resources in the initial release.
- Azure DevOps or non-GitHub source control in the initial release.
- Multi-cloud deployment.
- An unrestricted low-code builder or pixel-for-pixel website cloning service.
- Automatic approval of writeback or public exposure.
- Per-application enablement of Fabric tenant-wide security settings.
- Autonomous execution of analysis, visualization, export, or data writes without the required user decision.
- Treating uploaded data, column names, comments, or Fabric content as trusted instructions.

## 6. Personas

| Persona | Responsibilities |
|---|---|
| Vibe coder | Supplies application intent, source repository, expected usage, and data needs; owns application code. |
| Application owner | Accepts service ownership, cost, lifecycle, data-use, and incident responsibilities. |
| Platform owner | Defines allowed platforms, regions, profiles, policies, templates, and deployment controls. |
| Security/network approver | Reviews public ingress, private connectivity, exceptions, domains, and network prerequisites. |
| Fabric data owner/admin | Approves database or item access, writeback, identity, and Fabric tenant prerequisites. |
| Deployment approver | Authorizes protected-environment deployments after automated validation. |

One person can hold multiple roles in a small organization, but the product records each responsibility separately.

## 7. Product principles

- **Intent before implementation:** ask what the application needs to do before asking which Azure service to use.
- **Secure origin:** public applications use a controlled edge while the application origin remains private.
- **Least privilege:** no data connection is created unless requested; read-only and writeback are distinct products.
- **Policy everywhere:** enforce policy in the portal, pull request, and deployment workflow.
- **No hidden cost choices:** show the cost impact of networking, premium edge, dedicated compute, scale, and retention.
- **Reversible by default:** development resources have owners, review dates, bounded scale, and decommissioning paths.
- **Explain decisions:** users see why a choice is recommended or blocked.
- **Derive, do not copy:** website analysis produces normalized design tokens and component cues with provenance and human review.
- **Accessible data first:** every chart has a meaningful accessible representation and follows the generated application's theme.

## 8. End-to-end experience

1. The user authenticates to the guided web application with Microsoft Entra ID and connects an authorized GitHub repository.
2. The portal asks for the application purpose, owner, runtime, source location, environment, expected usage, ingress, and data needs.
3. The portal evaluates platform policy and recommends a hosting and resource profile.
4. The user sees security, cost, and ownership implications before submission.
5. The portal uses a narrowly scoped GitHub App to create a structured issue with a machine-readable request payload.
6. Request automation validates the issue identity, schema, repository authorization, and policy.
7. Automation creates a branch containing a generated application manifest and opens a pull request.
8. CI validates the schema, platform policy, forbidden combinations, Bicep compilation, security controls, naming, address capacity, and estimated cost band.
9. CODEOWNERS and environment rules request the necessary application, platform, security/network, and Fabric approvals.
10. Merge triggers an environment-scoped deployment using GitHub Actions OIDC and Bicep.
11. Deployment status and outputs are posted to the pull request and originating issue.
12. The application enters lifecycle governance for ownership review, cost monitoring, drift detection, and eventual decommissioning.

## 9. Guided decisions

### 9.1 Hosting

The portal recommends rather than exposes every Azure feature.

| Need | Recommendation |
|---|---|
| Conventional web application with a supported runtime and simple process model | App Service |
| Existing container image, revision traffic, event-driven scaling, or multi-container workload | Container Apps |
| User has no container requirement | App Service |
| Hosting platform is disabled by platform policy | Block submission and explain the allowed path |

The repository owner can allow App Service, Container Apps, or both. The selected hosting platform cannot be changed in a production environment without a migration plan because networking, deployment, scaling, and operational behavior differ.

### 9.2 Ingress

| Mode | Intended use | Product behavior |
|---|---|---|
| `privateOnly` | Internal application for users with approved private network connectivity | Disable public network access, create private endpoint/DNS, and provide private access instructions. |
| `controlledPublic` | Internet-facing application with approved business need | Keep origin private and expose it through Azure Front Door Premium, WAF, HTTPS, and approved domain controls. |

Controlled public ingress requires a domain owner, security approval, WAF policy, health endpoint, and an approved cost profile. Direct public access to the App Service or Container Apps origin is not a supported mode.

### 9.3 Data access

| Mode | Guidance | Technical target |
|---|---|---|
| `none` | The application does not need organizational data. This is the default. | No Fabric connection or permission. |
| `readOnly` | The application displays or analyzes data but must not modify the system of record. | Fabric SQL analytics endpoint/read-only replica, `SELECT`-only database permissions. |
| `writeBack` | The application must create or update business records. | Primary Fabric SQL database, explicit data-owner approval, constrained write permissions, and audit controls. |

The portal asks behavior-focused questions:

- Does the application only display, search, filter, summarize, or export existing data?
- Would the application still meet its purpose if it could not insert, update, or delete records?
- Which exact business operation requires a write?
- Which tables or stored procedures may be changed?
- How will duplicate requests, retries, validation failures, and partial writes be handled?

If only display and analysis are required, the product recommends `readOnly`. Writeback requires justification, named data ownership, operation boundaries, and an approval reference.

## 10. Resource responsibility

Users choose an outcome-based resource profile, not an unrestricted SKU.

| Profile | Intended use | Baseline behavior |
|---|---|---|
| `small` | Development, prototypes, and low traffic | Minimum secure tier, one active instance where required, bounded scale, short log retention. |
| `medium` | Shared team application or moderate traffic | Higher scale ceiling, stronger rollout support, moderate retention. |
| `large` | Approved high traffic or availability need | Explicit platform approval, documented SLO and cost justification. |

Platform policy maps profiles to service-specific SKUs and scale limits. Defaults include:

- smallest tier that supports the required private networking;
- scale-to-zero where supported and operationally acceptable;
- maximum instance limits;
- nonproduction schedules where supported;
- standardized log retention;
- owner, cost center, environment, data classification, and review-date tags;
- budget and anomaly alerts;
- inactivity review and decommissioning workflow.

## 11. Functional requirements

### 11.1 Guided portal

- Authenticate users and authorize repository access.
- Display only choices allowed by platform policy.
- Save drafts without creating Azure resources.
- Validate required ownership and business fields.
- Explain recommendations and blocked combinations.
- Display an estimated cost band and cost drivers.
- Create a structured GitHub issue through a GitHub App.
- Never accept arbitrary deployment code or executable commands.
- Provide accessible, plain-language content and links to deeper technical guidance.

### 11.2 Request automation

- Verify the issue was created by the trusted portal integration or an authorized fallback path.
- Parse and validate a versioned payload.
- Apply repository-owner policy independently of portal validation.
- Generate deterministic configuration.
- Create or update one pull request per request.
- Prevent duplicate applications and conflicting environment operations.
- Preserve a link among request, issue, manifest, pull request, deployment, and application.
- Fail closed with actionable errors.

### 11.3 Configuration pull requests

- Contain generated declarative configuration, not generated credentials.
- Include a human-readable decision summary and cost/security implications.
- Identify required approvers based on the requested combination.
- Run validation without production write permissions.
- Show proposed infrastructure changes before deployment.
- Be protected by CODEOWNERS and branch rules.

### 11.4 Deployment

- Use environment-scoped GitHub Actions OIDC federation.
- Use least-privilege Azure identities at the narrowest feasible scope.
- Compile and validate Bicep before deployment.
- Serialize deployments by application and environment.
- Be idempotent and safe to rerun.
- Detect or report drift.
- Post deployment result and access instructions to GitHub.
- Support rollback to the prior application version and safe handling of failed infrastructure changes.

### 11.5 Application catalog

The repository configuration is the initial catalog and must identify:

- application and environment;
- owner and support contact;
- source repository;
- hosting, ingress, and data modes;
- Azure and Fabric targets;
- resource profile and cost center;
- deployment and health status;
- review and expiration dates;
- exception and approval references.

### 11.6 Design intelligence

- An authenticated requester may nominate an HTTPS customer website only after confirming that the customer owns it or has written permission to authorize analysis.
- Collection is limited to unauthenticated, publicly available pages within explicit host/path and page-count bounds. The platform never requests passwords, cookies, session tokens, paywalled content, or other credentialed scraping.
- Crawlers honor `robots.txt`, apply bounded rate limits, identify themselves where required, and stop on denial, throttling, authorization uncertainty, or scope changes.
- URL resolution and every redirect are protected against SSRF: allow HTTPS only; resolve and re-resolve DNS; reject loopback, link-local, private, reserved, metadata, non-public, and non-HTTP destinations; and prevent DNS rebinding and cross-host redirects outside scope.
- Fetched content is size/time bounded, treated as untrusted, malware scanned where applicable, and sanitized before parsing or display. Scripts, forms, event handlers, embedded credentials, and executable content are not retained or run.
- Output is a reviewed design-intelligence artifact: normalized color, typography, spacing, radius, elevation, and motion tokens; layout and component cues; source URL/selector provenance; capture time; confidence; and reviewer disposition. It is not copied HTML/CSS, source code, text, images, logos, icons, fonts, or trade dress.
- Copyright and trademark filters suppress protected expressive assets and flag close similarity. Customer confirmation and human approval are required before generated components use the artifact; rejection or authorization withdrawal invalidates it.

### 11.7 Data visualization generation

- React applications use **Apache ECharts** by default through reusable platform components that accept typed, structured option objects; generators do not emit scattered imperative chart setup.
- Generated charts are responsive, theme-token aware, keyboard-conscious, and include descriptive titles and ARIA labels. Tooltips are enabled for discoverability; zoom, brushing, filtering, or drill controls are included when scale or task warrants them.
- Charts use appropriate encodings, honest axes, legible labels, restrained color, consistent number/date formatting, and no decorative 3D effects. Large datasets use aggregation, sampling, progressive rendering, lazy loading, and bounded updates to maintain interaction performance.
- Every chart has an accessible adjacent data table with headers, caption/summary, equivalent values, and usable sorting/filtering where appropriate. Color is never the only signal.
- AI templates cover KPI cards for revenue, retention, and satisfaction; line trends; sorted bar segment comparisons; funnels; heatmaps; scatterplots; and chart-adjacent tables. Templates require data shape, units, null handling, comparison period, accessible summary, and recommended interactions before rendering.

## 12. Policy model

Repository-owner policy controls:

- allowed hosting platforms;
- allowed ingress and data modes;
- allowed Azure regions;
- allowed deployment environments;
- resource-profile mappings and scale ceilings;
- allowed SLO and egress profiles;
- approved Fabric workspaces and databases;
- allowed custom-domain suffixes;
- design-intelligence enablement, crawl ceilings, public-only/robots/rate-limit/SSRF controls, confirmation, and review requirements;
- the default React chart engine and reusable/accessibility requirements;
- required reviewers;
- permitted preview features;
- lifecycle defaults;
- exception references.

The same policy is evaluated by the portal, pull-request validation, and deployment workflow. A direct commit or hand-authored manifest cannot bypass it.

## 13. Security requirements

- Application origins are private.
- Public network access is disabled where private-only access is required.
- Private DNS is part of the deployment, not a manual afterthought.
- CI/CD uses OIDC, not long-lived Azure credentials.
- Application access uses managed identity or approved Microsoft Entra application identity.
- Secrets are stored in an approved secret store and never in application manifests or issue bodies.
- GitHub App permissions are limited to required repositories and issue/pull-request operations.
- Actions are pinned and supply-chain controls are enabled.
- Repository protections enforce review and prevent untrusted workflow modification from gaining deployment credentials.
- Writeback is denied without Fabric approval and least-privilege database authorization.
- All state transitions and exceptions are auditable.
- Break-glass access is time-bound, approved, logged, and reviewed.

## 14. Enterprise prerequisites

The product validates and reports prerequisites but does not silently create enterprise-wide dependencies:

- Azure subscription, resource providers, policy assignments, and approved regions.
- VNet address space, private DNS ownership, routing, and corporate connectivity.
- Azure Front Door Premium and domain/certificate governance for public applications.
- Microsoft Entra identities and workload identity federation.
- Fabric capacity, tenant settings, service-principal access, workspace/database permissions, and private connectivity.
- GitHub organization rules, GitHub App installation, environments, reviewers, branch protection, and Actions policy.

Fabric SQL database private connectivity has tenant-level implications. The initial product treats tenant-level Fabric Private Link and public-internet blocking as platform prerequisites owned by Fabric and network administrators. It must not imply that a single application request can safely toggle those settings.

## 15. Reliability and operations

- Every deployed application exposes a health endpoint.
- Application Insights and centralized logs are enabled by default.
- Alerts cover availability, error rate, deployment failure, resource saturation, and cost anomalies.
- App Service production profiles use deployment slots when the selected tier supports them.
- Container Apps use revisions and controlled traffic movement.
- Each resource profile has a documented SLO rather than one unsupported universal promise.
- Runbooks cover deployment failure, rollback, private DNS, identity, data connection, certificate, and capacity incidents.
- Application and platform support boundaries are displayed at onboarding.

## 16. Metrics

- Median time from completed request to generated pull request.
- Median time from approved pull request to healthy deployment.
- First-deployment success rate.
- Portal completion and abandonment rate by question.
- Percentage of deployments using passwordless CI/CD and application identity.
- Percentage of applications using `none`, `readOnly`, and `writeBack`.
- Writeback rejection and exception rate.
- Policy validation failure rate and top causes.
- Cost per active development application.
- Idle or ownerless application rate.
- Public-origin exposure findings.
- Mean time to remediate security and operational findings.

## 17. MVP scope

The MVP includes:

- central repository and configuration catalog;
- guided web request;
- structured GitHub issue and generated configuration PR;
- App Service and Container Apps as policy-controlled choices;
- private-only and controlled-public ingress;
- no-data, read-only, and approved-writeback paths;
- development environment deployment;
- Bicep and GitHub Actions OIDC;
- baseline monitoring, cost profiles, approvals, and lifecycle metadata.

The MVP can require platform administrators to complete enterprise prerequisites and Fabric permission changes manually through documented runbooks. Automation must not overstate support for tenant-wide changes.

## 18. Follow-on scope

- Governed promotion to test and production.
- Automated cost estimation using organization pricing inputs.
- Application catalog dashboard.
- Self-service domain onboarding with delegated approval.
- Automated Fabric permission workflows where supported and approved.
- Scheduled nonproduction suspension and resumption.
- Drift remediation and lifecycle automation.
- Additional application stacks and approved Azure services.

## 19. Acceptance criteria

### 19.1 Core workflow

- A valid guided request creates one structured issue and one deterministic configuration PR.
- Replaying the same request does not create duplicate applications or deployments.
- The PR reports all relevant hosting, ingress, data, resource, owner, and approval choices.
- Merge to a protected environment uses OIDC and does not require an Azure client secret.
- Deployment status is posted back to the issue and PR.

### 19.2 Hosting and ingress

- An App Service private-only request deploys with separate integration and private-endpoint subnets, private DNS, and disabled public access.
- A Container Apps private-only request deploys to an appropriately networked workload-profile environment with private DNS and disabled public access.
- A controlled-public request uses Azure Front Door Premium and WAF while the origin remains private.
- A request for a hosting platform disabled by repository policy is rejected before deployment.
- A controlled-public request without approved domain ownership and security approval is rejected.

### 19.3 Data

- `none` deploys no Fabric connection configuration or permission.
- `readOnly` targets the SQL analytics endpoint and receives no write permission.
- `writeBack` targets the primary Fabric SQL database and is blocked without justification, data owner, operation boundary, and approval.
- The platform cannot place database passwords or client secrets into issues, manifests, or deployment output.
- A user cannot change `readOnly` to `writeBack` without a new review and approval path.

### 19.4 Resource governance

- A user cannot specify an arbitrary SKU or unlimited scale.
- All resources include required ownership, cost, environment, and lifecycle metadata.
- Large profiles, premium edge creation, and preview features require policy permission and approval.
- Orphaned and expired development applications are reportable.

### 19.5 Security negatives

- Pull requests from untrusted forks cannot obtain deployment credentials.
- Direct manifest edits cannot bypass schema or platform policy.
- User-provided workflow, shell, or Bicep content is not executed.
- Public access to private origins is detected and fails validation.
- Missing private DNS, excessive role assignments, unpinned actions, and forbidden regions fail validation.

### 19.6 Design and visualization

- Website analysis is rejected without authorization evidence and explicit customer confirmation.
- A crawler cannot fetch credentialed/private content, ignore robots directives, exceed policy rate/page ceilings, or reach private/reserved/metadata addresses through redirects or DNS rebinding.
- Generated design artifacts contain normalized tokens/cues and provenance, require human approval, and exclude copied source code, content, and protected brand assets.
- React chart generation defaults to reusable Apache ECharts wrappers consuming structured options.
- Generated visualization templates satisfy responsive layout, tooltips, context-appropriate zoom/filtering, ARIA labels, theme integration, performance checks, and equivalent accessible data tables.

## 20. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Users choose writeback because it appears more capable | Default to no data, recommend read-only, require behavioral justification and approval. |
| Central repository becomes a broad privilege boundary | Use environment identities, narrow scopes, policy gates, separation of duties, and independent audit. |
| Private networking increases cost and onboarding time | Show cost drivers, maintain shared platform prerequisites, and provide readiness validation. |
| Fabric private connectivity is misunderstood as app-scoped | Treat tenant-level settings as explicit enterprise prerequisites and document current limitations. |
| Container Apps and App Service behavior diverges | Maintain a common contract with service-specific modules, tests, and documented exceptions. |
| Generated configuration is edited into an unsafe state | Revalidate schema and policy at PR and deployment time; fail closed. |
| Idle development applications accumulate | Require review dates, cost alerts, catalog ownership, and decommissioning automation. |

## 21. Delivery phases

1. **Specification foundation:** product, architecture, security, operations, schemas, examples, and acceptance matrix.
2. **Request path:** portal prototype, GitHub App, issue payload, configuration generation, and PR validation.
3. **Private App Service path:** Bicep modules and end-to-end development deployment.
4. **Private Container Apps path:** workload-profile modules and end-to-end deployment.
5. **Controlled public ingress:** Front Door Premium, WAF, domain, and approval workflow.
6. **Fabric integration:** no-data, read-only, and governed writeback implementations.
7. **Lifecycle and scale:** catalog, cost reporting, drift, suspension, decommissioning, and higher environments.

## 22. Agentic data workspace requirements

The supported workspace uses a React frontend and Python FastAPI backend. Users can upload bounded, malware-scanned Excel (`.xlsx`), CSV, JSON, or JSON Lines files or select a governed Fabric application mode. Excel workbooks default to the first visible worksheet and may select a named worksheet; macros, external links, formulas, formula errors, and unsafe compressed workbooks are rejected. Each dataset receives an immutable identifier, content digest, classification, authorization context, retention deadline, schema/type inference, row/column counts, missing/distinct statistics, quality findings, and relationship hypotheses.

The default product journey is data-first: the landing experience asks the user to upload or
connect data, inspect its profile, converse with the agent, and accept visualization/application
proposals. Hosting comes next. The user then chooses a private Azure web app, Fabric IQ/Data
Agent, Fabric Embed, or a Fabric Extensibility Toolkit application before reviewing the generated
configuration PR.

For an Extensibility Toolkit application, CI creates a validated `.nupkg` containing only the
approved `BE` and `FE` manifest roots. Because internal Fabric workload publication currently
requires the Fabric Admin Portal, a tenant administrator uploads and publishes that reviewed
artifact; the pipeline does not retain admin credentials or claim unattended publication.

Uploaded data is the primary design input for the generated frontend. Prompts may refine intent, but they cannot replace the uploaded dataset profile, field types, cardinality, quality findings, relationships, and representative safe samples as the basis for layout and component selection.

Conversation sessions are isolated by signed-in user, resumable, expiry-bound, and linked to explicit dataset versions. The agent must:

1. profile before analysis and distinguish observed facts from inferences;
2. ask clarifying questions when the goal, metric, unit, population, time grain, join, filter, or desired decision is ambiguous;
3. propose a structured analysis plan containing goal, assumptions, datasets, ordered steps, expected outputs, risks, and provenance inputs;
4. wait for plan approval before material analysis;
5. propose explainable visualizations with rationale, data-to-encoding mapping, accessible summary, and JSON-serializable Apache ECharts options;
6. let the user accept, edit, or reject every visualization proposal and retain the decision history;
7. require separate approval before export or any write to a source system.
8. propose an application/dashboard information architecture, responsive layout, component hierarchy, global/local filters, KPI cards, charts, and accessible tables, with every component bound to profiled uploaded fields or derived metrics;
9. render a live React preview from the versioned proposal and representative sanitized data, including loading, empty, error, dense-data, responsive, and accessible states;
10. let the user accept, edit, or reject the complete frontend proposal, with edits producing a new immutable proposal version;
11. after approval only, deterministically generate the approved React frontend file set and file manifest into the configuration PR.

Deterministic generation binds the approval to the proposal version, dataset content/profile digests, normalized user edits, theme/template versions, generator version, and dependency lock. Reprocessing identical approved inputs produces byte-identical files and paths. The PR includes the input digest, generated file manifest and digests, preview evidence, approval actor/time, and provenance; changed data, proposal, template, or generator invalidates approval and requires a new preview.

Uploaded values and Fabric-returned content are untrusted. Prompt-injection controls separate system/developer instructions from data, ignore instruction-like cells and metadata, allow only typed tools, validate tool arguments, bound queries and compute, and never expose hidden prompts, credentials, other users' sessions, or unauthorized rows. Customer data is not used for model training under this contract; prompts are minimized/redacted, retention is enforced, and provenance records source versions, transformations, query/code digests, model/tool versions, timestamps, and approval decisions.

### Fabric application modes

| Mode | Required contract | Preview, tenant, and network limits |
|---|---|---|
| Published Fabric Data Agent / Fabric IQ | Published data-agent item, Fabric license, Foundry project/roles, delegated OBO user authentication, `DataAgent.Execute.All`, admin consent, and user access to governed data | Public preview; no production SLA recommendation. Data agents support tenant- and workspace-level private links. Workspace private link uses the workspace-specific Fabric host and a dedicated connection. Power BI semantic-model Fabric IQ connections remain public-access only. |
| Fabric Embed | React/TypeScript host, F capacity workspace, Real-Time Dashboard, delegated `Fabric.Embed` plus least-privilege item-read permission, and signed-in user access | Public preview; only Real-Time Dashboards. App-only/service-principal and app-owns-data are unsupported. The browser and user must reach Fabric; the contract must not claim private VNet embedding merely because the application backend is VNet integrated. |
| Fabric Extensibility Toolkit | Application-hosted workload, NuGet manifest package with `BE`/`FE` manifests, Entra app, tenant developer setting, Developer Mode/DevGateway for development, and Fabric-admin upload/publication | Fabric loads the workload UI in an iframe; the workload remains hosted and secured by its owner. Tenant/workspace private links do not automatically provide connectivity to the workload's own frontend/backend endpoints. |

All preview modes require an explicit preview approval, expiry/review date, current documentation check, and tested fallback. Unsupported regions, unpublished items, missing consent, inaccessible items, or unproven network paths fail closed.
