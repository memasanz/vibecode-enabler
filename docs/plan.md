# VibeCode Enabler delivery plan

## Product architecture

VibeCode Enabler authors one portable web application and publishes it through
target adapters. The authoring experience is not constrained by App Service,
Container Apps, or Fabric.

1. **Data workspace** securely ingests Excel, CSV, and JSON and creates a typed,
   privacy-reduced data contract.
2. **Coding agent** edits real React, HTML, CSS, and chart configuration in an
   isolated workspace.
3. **Visual loop** builds the site, renders it in a sandboxed iframe, and uses
   bounded browser inspection for generated output and explicitly authorized
   public design references.
4. **Review boundary** validates dependencies, generated files, data access,
   accessibility, security, and infrastructure before creating a pull request.
5. **Publishing adapters** deploy the same reviewed application to private
   Azure App Service or Container Apps, package it as a Fabric application, and
   optionally bind Fabric SQL with least-privilege read-only or writeback roles.

## Definition of done

- Five materially different Excel workbooks complete upload-to-generated-site
  acceptance tests.
- Conversational changes alter the built iframe, not only agent text or a theme
  model.
- Every "applied" confirmation is tied to a changed build digest rendered by
  the iframe.
- The generated application is committed through a reviewed GitHub pull
  request in `memasanz/vibecode-enabler`.
- A private App Service deployment passes health and browser checks.
- A Fabric application package is built and validated.
- A Fabric application configured for Fabric SQL writeback proves insert,
  update, read-after-write, permission denial outside the allowed schema, and
  audit telemetry.
- Production deployment remains approval-gated and uses GitHub OIDC and
  managed identity without long-lived credentials.

## Delivery sequence

See `docs/sprints/` for executable sprint contracts.

## Current status

Last verified: 2026-07-31. Local stack runs from this repository with
`DATA_AGENT_PROVIDER=copilot` (API on `127.0.0.1:8000`, portal on
`127.0.0.1:5174`).

| Area | Status | Evidence |
|------|--------|----------|
| Repository baseline published | Done | `main` at `db4b53d` in `memasanz/vibecode-enabler` |
| TypeScript typecheck, tests, build | Passing | 141 tests across 7 workspaces |
| Python tests | Passing | 50 tests across 4 packages |
| Bicep build and lint | Passing | `infra/main.bicep`, no errors |
| Workflow YAML, schema, and policy validation | Passing | 5 workflows, 4 applications, 1 policy |
| Fabric package build | Passing | `scripts/package-fabric-app.py` |
| Workbook ingestion acceptance | Passing | `scripts/acceptance-workbooks.py`: 6 workbooks, 12 worksheets, all renderable |
| Coding-agent edit loop | Passing at API level | `scripts/acceptance-agent-chat.py`: 5 structured operations returned |
| Browser iframe render confirmation | Passing | `apps/portal/src/EmbeddedPreview.test.tsx`: a revision bump with identical content reports `changed: false`; a title edit and a chart-type swap both report `changed: true` |
| Authorized browser inspection and visual loop | Outstanding | Sprints 02 |
| Azure deployment | Blocked | `.azure/deployment-plan.md` awaits approval; App Service also needs the private runner |
| Fabric tenant install and SQL writeback | Blocked | Needs Fabric administrator, workspace, and database access |

### Reproducing the acceptance checks

```powershell
# from the repository root, with the API running on 127.0.0.1:8000
python scripts\acceptance-workbooks.py
python scripts\acceptance-agent-chat.py
```

`acceptance-workbooks.py` requires no model credentials. `acceptance-agent-chat.py`
requires a working server-side Copilot session and exercises the real agent.

