# Secure Vibe Coding Platform

This repository defines a governed self-service platform for deploying secure Azure web applications from GitHub.

A guided web application helps a developer describe the application, access model, and data needs. The platform creates a structured GitHub issue, generates a configuration pull request, validates it against repository-owner policy, and deploys approved changes with GitHub Actions, OpenID Connect, Azure CLI, and Bicep.

Generation can also derive reviewed design tokens and component cues from an explicitly authorized, public customer website. It does not clone pages or perform credentialed scraping. React data visualizations default to reusable Apache ECharts components with structured options, responsive/theme integration, accessible interactions, and equivalent data tables.

The contracts also define a Cursor-like **agentic data workspace**: a React frontend with a Python FastAPI backend where uploaded XLSX/CSV/JSON/JSONL data is the primary input for building the frontend, with governed Fabric content as an optional connected source. The agent profiles datasets, proposes the application/dashboard layout, component hierarchy, filters, KPI cards, charts, and tables, and provides a live React preview. Users accept, edit, or reject the proposal before deterministic approved React files are generated into the configuration PR. Dataset instructions are untrusted data, not agent commands; every result carries source and transformation provenance.

## Supported choices

| Decision | Options |
|---|---|
| Hosting | Azure App Service, Azure Container Apps |
| Ingress | Private-only, controlled public ingress through Azure Front Door Premium and WAF |
| Data | None, read-only Fabric SQL analytics endpoint, writeback to Fabric SQL database |
| Infrastructure | Bicep |
| Delivery | GitHub Actions with OIDC federation |
| Design reference | Authorized public HTTPS pages → normalized, provenance-bearing, human-reviewed tokens/cues |
| React charts | Apache ECharts through reusable governed components |
| Data workspace | React + Python FastAPI; XLSX/CSV/JSON/JSONL upload, profiling, conversational analysis, explicit approvals |
| Fabric application modes | Published Fabric Data Agent through Fabric IQ, Fabric Embed, or Extensibility Toolkit workload manifest |

Fabric IQ and Fabric Embed are public-preview capabilities and require delegated signed-in-user identity. Fabric IQ requires published Fabric items and consented permissions; Fabric Embed currently supports only Real-Time Dashboards on Fabric capacity and does not support app-only/app-owns-data. Extensibility Toolkit workloads are application-hosted, manifest-driven web apps rendered in Fabric and require tenant developer settings, Developer Mode for development, and Fabric-admin publication. Network support is mode-specific; do not infer VNet reachability from a Fabric workspace setting.

The platform does not execute arbitrary user-provided infrastructure or workflow code. Repository-owner policy controls the allowed hosting platforms, ingress modes, data modes, regions, resource profiles, and Fabric resources.

## Repository map

- `docs/product-spec.md` - product requirements, scope, metrics, and acceptance criteria.
- `docs/user-journeys.md` - guided request and approval experience.
- `docs/architecture.md` - Azure, GitHub, networking, identity, and Fabric design.
- `docs/security.md` - threat model, controls, and enterprise prerequisites.
- `docs/operations.md` - deployment, observability, lifecycle, and support model.
- `schemas/` - versioned platform-policy and application configuration contracts.
- `examples/` - valid and invalid configurations.
- `packages/contracts/` - strict TypeScript contracts and JSON Schema validators.
- `packages/policy/` - cross-document platform-policy enforcement and CLI.
- `packages/style-discovery/` - authorized, SSRF-safe design-token discovery.
- `packages/charts/` - reusable React/Apache ECharts components and templates.
- `apps/portal/` - runnable guided request frontend.
- `services/request-automation/` - GitHub App and local mock issue/PR automation.
- `services/data-agent-api/` - bounded FastAPI upload, profiling, aggregate query,
  visualization proposal, and SSE agent service with optional Copilot SDK runtime.
- `infra/` - deployable private App Service Bicep modules.
- `.github/` - request, review, and workflow governance.

## Product status

The MVP request path is implemented. It supports a credential-free local mode
and GitHub App mode for generating real issues and configuration pull requests.

## Node workspace

Node.js 22 or later is required. Install and validate the workspace from the
repository root:

```powershell
npm ci
npm run validate
npm run dev
```

Open `http://127.0.0.1:5173`. The automation service runs at
`http://127.0.0.1:3001` in mock mode and persists generated issue, application,
and pull-request artifacts under `output/request-automation/`.

If port `5173` is already occupied, stop that process or run the portal on
another port and set the automation service `CORS_ORIGIN` to the exact portal
origin.

To create real GitHub issues and pull requests, configure the allowlisted
repository and GitHub App values documented in
`services/request-automation/README.md`, then set `AUTOMATION_MODE=github`.
