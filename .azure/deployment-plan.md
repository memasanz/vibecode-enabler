# Azure Deployment Plan

> **Status:** Planning

Generated: 2026-07-31T02:05:31-05:00

---

## 1. Project Overview

**Goal:** Deploy and prove the secure VibeCode Enabler through three governed paths: a private Azure App Service application, a private Azure Container Apps application, and a Microsoft Fabric application package with an optional Fabric SQL writeback adapter.

**Path:** Add components and deploy an existing application.

**Delivery order:**

1. Deploy the private App Service path and verify the portal/API.
2. Build and publish the same application image to private Container Apps.
3. Package and validate the Fabric application.
4. Validate Fabric SQL read-only and approved writeback modes when tenant, workspace, database, and administrator access are available.

---

## 2. Requirements

| Attribute | Value |
|-----------|-------|
| Classification | Development |
| Scale | Small |
| Budget | Cost-Optimized |
| Subscription | ME-MngEnvMCAP272547-memasanz-1 (`7ee2b43a-eaea-4259-be7b-c8c220bfbcf9`) |
| Location | `eastus2` |
| Resource group | `rg-vibecode-enabler-dev` |
| Ingress | Private-only by default |
| Data modes | `none`, `readOnly`, and explicitly approved `writeBack` |

The subscription and region were previously selected for this implementation. Azure CLI confirms that subscription is active, the target resource group does not yet exist, B1 Linux App Service is offered in East US 2, and all regional resource types needed by the first deployment are available there.

---

## 3. Components Detected

| Component | Type | Technology | Path |
|-----------|------|------------|------|
| Guided workspace | Frontend | React 19, TypeScript, Vite, ECharts | `apps/portal` |
| Data agent | API | Python 3.12, FastAPI, GitHub Copilot SDK | `services/data-agent-api` |
| Profiling | Library | Python | `python-packages/data-profiler` |
| Visualization recommendations | Library | Python | `python-packages/visualization-recommender` |
| Fabric integration | Library | Python | `python-packages/fabric-integration` |
| Request automation | Service | TypeScript | `services/request-automation` |
| Fabric workload | Package | Microsoft Fabric Extensibility Toolkit | `fabric-app` |
| Infrastructure | IaC | Bicep | `infra` |
| Delivery automation | CI/CD | GitHub Actions with Azure OIDC | `.github/workflows` |

---

## 4. Recipe Selection

**Selected:** Bicep with Azure CLI deployment commands in GitHub Actions.

**Rationale:** The repository already contains reviewed Bicep modules and pinned GitHub Actions. Keeping this path avoids a second infrastructure abstraction, preserves policy-driven App Service versus Container Apps selection, and supports private deployment through a VNet-connected self-hosted runner.

---

## 5. Architecture

**Stack:** Private App Service and private Container Apps, sharing monitoring and governed network patterns.

### Service Mapping

| Component | Azure Service | SKU |
|-----------|---------------|-----|
| React portal + FastAPI | Azure App Service for Linux | B1 for development |
| Containerized portal + API | Azure Container Apps | Consumption, 0.5 vCPU / 1 GiB, 1-3 replicas |
| Container images | Azure Container Registry | Basic |
| Copilot credential | Azure Key Vault | Standard |
| Inbound network | Private Endpoint + Private DNS | Standard |
| Outbound private access | VNet integration / Container Apps infrastructure subnet | Regional VNet |
| Logs | Log Analytics | PerGB2018, 30-day retention |
| APM | Application Insights | Workspace-based |
| Runtime identity | System-assigned managed identity | No charge |

### Security and Delivery Decisions

- Public network access remains disabled on private application origins.
- App Service package deployment uses the private SCM endpoint and therefore requires a self-hosted GitHub Actions runner labeled `self-hosted`, `linux`, and `vibecode-private` with VNet/DNS reachability.
- GitHub Actions authenticates to Azure through OIDC; no Azure client secret is used.
- The server-side Copilot credential must be supplied through an approved GitHub Environment secret and written to Key Vault during deployment. The App Service and Container App consume it through managed identity/Key Vault integration. It is never exposed to the browser or committed.
- The production code path must fail clearly when Copilot authentication is unavailable; it must not silently claim that an edit was applied.
- Fabric packaging does not create Fabric tenant resources. Tenant installation and Fabric SQL permissions require Fabric administrator and workspace/database approvals.

### Estimated Development Cost

| Meter | Current retail price | Planning assumption |
|-------|----------------------|---------------------|
| App Service B1 Linux | $0.017/hour | About $12.41/month at 730 hours |
| Private Endpoint | $0.01/hour | About $7.30/month, plus processed data |
| Private DNS zone | $0.50/zone-month for the first tier | About $0.50/month, plus queries |
| Log Analytics | $2.30/GB analytics logs | Usage-based; 30-day retention |
| Container Apps | Consumption pricing | Scale/replica usage-based |
| Container Registry Basic | Usage-based regional retail rate | One small development registry |
| Key Vault Standard | Transaction-based | Negligible at development volume |

Retail prices are USD list prices from the Azure Retail Prices API and are estimates, not billing guarantees.

---

## 6. Provisioning Limit Checklist

Azure quota CLI checks were run first for `Microsoft.Web`, `Microsoft.Network`, `Microsoft.OperationalInsights`, `Microsoft.App`, `Microsoft.ContainerRegistry`, and `Microsoft.KeyVault`. This subscription returned no provider-specific rows for these checks, so documented hard limits and live resource counts were used as the required fallback.

| Resource Type | Number to Deploy | Total After Deployment | Limit/Quota | Notes |
|---------------|------------------|------------------------|-------------|-------|
| `Microsoft.Web/serverfarms` | 1 | 1 in target RG | 800 per resource type per RG | Quota CLI returned no row; B1 Linux is offered in East US 2. Subscription currently has 3 plans in the region. |
| `Microsoft.Web/sites` | 1 | 1 in target RG | 800 per resource type per RG | Quota CLI returned no row; East US 2 is supported. |
| `Microsoft.App/managedEnvironments` | 1 | 7 in region | 50 per region | Live count is 6; documented Container Apps environment limit is 50. |
| `Microsoft.App/containerApps` | 1 | 1 in target RG | 800 per resource type per RG | One application is planned; maximum replicas are bounded at 3. |
| `Microsoft.ContainerRegistry/registries` | 1 | 1 in target RG | 800 per resource type per RG | Quota CLI returned no row. Subscription currently has 8 registries in East US 2. |
| `Microsoft.KeyVault/vaults` | 1 | 1 in target RG | 800 per resource type per RG | Quota CLI returned no row. Subscription currently has 4 vaults in East US 2. |
| `Microsoft.Network/virtualNetworks` | 1 | 1 in target RG | 800 per resource type per RG | Quota CLI returned no row; East US 2 is supported. |
| `Microsoft.Network/virtualNetworks/subnets` | 3 | 3 in target RG | 800 per resource type per RG | Dedicated App Service integration, private endpoint, and Container Apps subnets. |
| `Microsoft.Network/privateEndpoints` | 2 | 2 in target RG | 800 per resource type per RG | One private endpoint per hosting origin. |
| `Microsoft.Network/privateDnsZones` | 2 | 2 in target RG | 800 per resource type per RG | App Service and Container Apps private DNS zones are global resources. |
| `Microsoft.OperationalInsights/workspaces` | 1 | 1 in target RG | 800 per resource type per RG | Quota CLI returned no row; East US 2 is supported. |
| `Microsoft.Insights/components` | 1 | 1 in target RG | 800 per resource type per RG | Workspace-based Application Insights. |
| `Microsoft.Insights/diagnosticSettings` | 2 | 2 in target RG | 5 per resource | One setting per application resource, below the per-resource limit. |

**Status:** All planned resources are within the checked limits.

---

## 7. Execution Checklist

### Phase 1: Planning

- [x] Analyze workspace
- [x] Gather requirements
- [x] Confirm the previously selected subscription and location
- [x] Prepare resource inventory
- [x] Run quota CLI checks and fallback validation
- [x] Scan codebase
- [x] Select Bicep recipe
- [x] Plan architecture
- [ ] User approved this deployment plan

### Phase 2: Execution

- [ ] Add Key Vault and managed-identity secret access
- [ ] Add ACR and deterministic image build/push
- [ ] Complete private Container Apps image deployment
- [ ] Validate the App Service package layout and Python startup
- [ ] Configure OIDC variables, protected environments, and the private runner prerequisite
- [ ] Set the approved Copilot credential without exposing it in source or logs
- [ ] Run local functional verification with all workbook fixtures
- [ ] Update this plan status to `Ready for Validation`

### Phase 3: Validation

- [ ] Invoke `azure-validate`
- [ ] Validate Bicep build, lint, and what-if
- [ ] Validate workflow syntax and policy controls
- [ ] Validate application build and targeted tests
- [ ] Update plan status to `Validated`
- [ ] Record validation proof below

### Phase 4: Deployment

- [ ] Invoke `azure-deploy`
- [ ] Deploy and verify private App Service
- [ ] Deploy and verify private Container Apps
- [ ] Generate and validate the Fabric package
- [ ] Install/test the Fabric app when tenant administrator access is available
- [ ] Validate Fabric SQL read-only/writeback when workspace/database approvals are available
- [ ] Update plan status to `Deployed`

---

## 8. Validation Proof

| Check | Command Run | Result | Timestamp |
|-------|-------------|--------|-----------|
| Pending | Pending `azure-validate` execution | Pending | Pending |

**Validated by:** Pending

**Validation timestamp:** Pending

---

## 9. Files to Generate or Modify

| File | Purpose | Status |
|------|---------|--------|
| `.azure/deployment-plan.md` | Deployment source of truth | Complete |
| `infra/main.bicep` | Compose hosting, ACR, Key Vault, network, and monitoring | Existing; modification planned |
| `infra/modules/key-vault.bicep` | Secure server-side Copilot credential | Planned |
| `infra/modules/container-registry.bicep` | Governed application image registry | Planned |
| `.github/workflows/deploy-nonproduction.yml` | Build, provision, and privately publish both hosting modes | Existing; modification planned |
| `services/data-agent-api` deployment configuration | Fail-safe headless Copilot startup | Existing; validation/modification planned |
| `fabric-app` | Fabric deployment package | Existing; validation planned |

---

## 10. Next Steps

> Current: Awaiting deployment-plan approval.

1. Approve this plan.
2. Implement the Key Vault, ACR, private publishing, and headless agent changes.
3. Hand off to `azure-validate`, then `azure-deploy`.
