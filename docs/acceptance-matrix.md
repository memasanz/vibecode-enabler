# Acceptance matrix

## Supported combinations

All combinations remain subject to repository-owner policy, enterprise prerequisites, and required approvals.

| Hosting | Ingress | Data | Expected result |
|---|---|---|---|
| App Service | Private-only | None | Deploy private origin, VNet integration, private endpoint, private DNS, no Fabric configuration. |
| App Service | Private-only | Read-only | Add least-privilege connection to the Fabric SQL analytics endpoint. |
| App Service | Private-only | Writeback | Require Fabric approval and connect to the primary Fabric SQL database with constrained write permissions. |
| App Service | Controlled public | None | Add Front Door Premium and WAF with Private Link to the private origin. |
| App Service | Controlled public | Read-only | Public edge/private origin plus read-only Fabric access. |
| App Service | Controlled public | Writeback | Public edge/private origin plus separately approved writeback access. |
| Container Apps | Private-only | None | Deploy a private workload-profile environment/application with private DNS and no Fabric configuration. |
| Container Apps | Private-only | Read-only | Add least-privilege connection to the Fabric SQL analytics endpoint. |
| Container Apps | Private-only | Writeback | Require Fabric approval and connect to the primary Fabric SQL database with constrained write permissions. |
| Container Apps | Controlled public | None | Add Front Door Premium and WAF Private Link to the private Container Apps origin. |
| Container Apps | Controlled public | Read-only | Public edge/private origin plus read-only Fabric access. |
| Container Apps | Controlled public | Writeback | Public edge/private origin plus separately approved writeback access. |

## Required validations

| Area | Validation |
|---|---|
| Identity | Trusted requestor, authorized source repository, named application owner, valid deployment identity. |
| Policy | Hosting, ingress, data mode, region, profile, domain, Fabric target, and preview use are allowed. |
| Networking | Address capacity, subnet purpose/delegation, private endpoint, DNS, routing, and public-access state are valid. |
| Data | Target matches mode; read-only cannot receive writes; writeback includes data owner, operation boundary, and approval. |
| Resource | Profile maps to an approved SKU and bounded scale; tags, cost center, and review date exist. |
| Delivery | Bicep compiles, actions are pinned, OIDC is used, environment protections exist, deployment is serialized. |
| Operations | Health endpoint, telemetry, alert ownership, support contact, rollback path, and lifecycle metadata exist. |
| Design intelligence | Customer authorization/confirmation, public HTTPS scope, robots/rate/page limits, SSRF controls, sanitization, normalized provenance, and human approval are valid. |
| Visualization | React uses reusable Apache ECharts components with structured options; required accessibility, interaction, theme, table, and performance controls pass. |
| Data agent | React/FastAPI architecture, uploaded data as primary frontend input, session isolation, profiling, clarification, approved plans, layout/component/filter/KPI/chart/table proposals, live preview, accept/edit/reject, deterministic PR file generation, provenance, privacy, prompt-injection controls, and approval gates are declared. |
| Fabric application | Mode-specific preview, capacity, publication, delegated permission, tenant setting, item access, and network prerequisites are present and current. |

## Mandatory rejection cases

1. Requested hosting platform is disabled by platform policy.
2. Requested ingress or data mode is disabled by platform policy.
3. Controlled public ingress has no approved domain or security approval.
4. The application origin permits direct public access.
5. App Service uses the same subnet for VNet integration and private endpoints.
6. Container Apps private endpoint or Front Door Private Link is requested without an approved workload-profile design.
7. Read-only targets the primary writeable Fabric SQL database or receives write permission.
8. Writeback has no business justification, data owner, operation boundary, or approval reference.
9. A Fabric resource is outside the platform allowlist.
10. An arbitrary SKU, region, scale ceiling, Bicep file, workflow, or command is supplied.
11. Required owner, support, cost, classification, or lifecycle metadata is missing.
12. A pull request from an untrusted context attempts to use deployment credentials.
13. A deployment would use a long-lived Azure credential.
14. Private DNS or a required enterprise network prerequisite is absent.
15. A preview feature is requested when platform policy has not explicitly enabled it.
16. Website analysis lacks customer ownership/written permission, explicit confirmation, or human approval.
17. A requested source requires authentication, is non-public, violates robots directives, exceeds rate/page limits, redirects outside scope, or resolves to a private/reserved/metadata address.
18. A design artifact includes copied code/content or unapproved copyrighted, trademarked, or trade-dress elements.
19. A generated React chart bypasses the reusable Apache ECharts wrapper, accepts executable options, lacks an accessible equivalent table, or fails responsive/theme/performance/accessibility checks.
20. Uploaded or Fabric-returned content can alter system instructions, select arbitrary tools, expose another session, or bypass plan/proposal/export/write approval.
21. A data workspace lacks dataset digests/profiles, resumable isolated sessions, clarification behavior, structured plans, proposal rationale/data mapping, or provenance.
22. Fabric IQ targets an unpublished item, lacks delegated OBO/admin consent, or claims unsupported VNet access; workspace private link uses the shared host.
23. Fabric Embed uses app-only/app-owns-data, embeds a non-Real-Time-Dashboard item, lacks F capacity/user access, or claims general Fabric item support during preview.
24. An Extensibility Toolkit request lacks the manifest package, tenant developer setting, Developer Mode/DevGateway development path, Fabric-admin publication, or owner-hosted endpoint responsibility.
25. A frontend proposal is based primarily on an unconstrained prompt rather than the uploaded dataset/profile, or includes an unbound filter, KPI, chart, or table.
26. React files are generated before an accepted/edited live preview, outside the approved generated path, with non-allowlisted dependencies, or without proposal/data/template/generator/lockfile digests.
27. Reprocessing identical approved inputs produces different file paths or bytes, or a changed input reuses stale approval.

## MVP test scenarios

| ID | Scenario | Pass condition |
|---|---|---|
| MVP-01 | Valid private App Service with no data | Issue and deterministic PR are created; validation succeeds; origin is private. |
| MVP-02 | Valid private Container Apps with read-only data | SQL analytics endpoint is selected and write permission is absent. |
| MVP-03 | Valid controlled-public App Service | Front Door Premium/WAF is present and direct origin access is blocked. |
| MVP-04 | Valid controlled-public Container Apps | Front Door reaches the private workload-profile origin through Private Link. |
| MVP-05 | Approved App Service writeback | Primary Fabric SQL target and constrained write authorization are configured. |
| MVP-06 | Duplicate issue delivery | Existing request/PR is updated or reused; no duplicate application is created. |
| MVP-07 | Failed deployment | GitHub receives a failure status and actionable diagnostics; prior healthy version remains available where supported. |
| MVP-08 | Policy change after PR creation | Deployment re-evaluates current policy and blocks a now-forbidden request. |
| MVP-09 | Expired development application | Application is reported for owner review and approved decommissioning. |
| MVP-10 | Unauthorized manifest edit | CI rejects the edit before deployment. |
| MVP-11 | Authorized public design reference | The bounded crawl succeeds and yields only normalized tokens/cues with provenance; human review approves the artifact before generation. |
| MVP-12 | Unsafe design source | Credentialed/private/robots-denied/out-of-scope/SSRF destinations are rejected without fetching protected content. |
| MVP-13 | React analytics generation | Apache ECharts wrappers render governed KPI, trend, comparison, funnel, heatmap, scatterplot, and table templates responsively with equivalent accessible tables. |
| MVP-14 | Uploaded-data conversation | XLSX/CSV/JSON/JSONL is scanned, profiled, isolated to the user/session, and retained only for the declared period. XLSX formulas, macros, external links, and unsafe archives are rejected. |
| MVP-15 | Clarification and plan approval | Ambiguous intent produces questions; analysis does not run until the structured plan is accepted or edited. |
| MVP-16 | Visualization decision | Explainable ECharts options can be accepted, edited, or rejected; only accepted/edited versions render and all versions retain provenance. |
| MVP-17 | Prompt injection in data | Instruction-like cells/JSON values are ignored as commands and cannot expand tools, data scope, or approvals. |
| MVP-18 | Published Fabric Data Agent | Delegated OBO access to a published item succeeds with consent and user authorization; incorrect private-link host fails closed. |
| MVP-19 | Fabric Embed preview | A signed-in authorized user embeds a Real-Time Dashboard on F capacity; app-only and unsupported item types fail validation. |
| MVP-20 | Extensibility workload manifest | Valid `BE`/`FE` manifest package and tenant/admin prerequisites are recorded; owner-hosted endpoints remain explicitly in scope. |
| MVP-21 | Uploaded-data frontend proposal | The uploaded dataset/profile drives a responsive layout, component hierarchy, filters, KPI cards, charts, and tables with explicit data bindings. |
| MVP-22 | Live React preview approval | The user can inspect responsive/loading/empty/error/accessibility states and accept, edit, or reject; edits create a new preview version. |
| MVP-23 | Deterministic configuration PR files | An approved proposal generates only allowlisted React files plus a manifest in the configuration PR; clean regeneration yields identical paths and bytes. |
| MVP-24 | Approval invalidation | Changing dataset/profile, proposal, template, generator, or dependency lock invalidates approval and blocks file generation until a new preview is approved. |
