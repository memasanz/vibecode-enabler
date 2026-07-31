# GitHub Actions workflows

All workflows deny permissions by default, pin external actions to full commit SHAs, set job timeouts, and avoid long-lived Azure credentials.

## Pull request validation

`pull-request-validation.yml` runs untrusted PR code with read-only repository access and no Azure identity. It installs with `npm ci`, typechecks, tests, builds, validates the valid and intentionally invalid policy examples through `packages/policy/dist/cli.js`, and builds/lints `infra/main.bicep`.

## Request/config generation

`generate-request-config.yml` runs from manual dispatch or an issue receiving the `app-request` label. Labeled-issue generation is accepted only when the issue author is an `OWNER`, `MEMBER`, or `COLLABORATOR`. Manual requests use a safe JSON path under `examples/` or `applications/`; labeled issues must contain one fenced JSON application document.

The default is an explicit mock/dry-run. `auto` uses the repository-scoped GitHub App only from the default branch and when both `REQUEST_AUTOMATION_APP_ID` and `REQUEST_AUTOMATION_PRIVATE_KEY` are configured. The App must have only the issue, contents, and pull-request permissions required by `services/request-automation`. Normalized requests and redacted generation reports are retained as short-lived artifacts.

## Nonproduction deployment

`deploy-nonproduction.yml` deploys `infra/main.bicep` after an Azure what-if. It runs for trusted `main` infrastructure changes or manual dispatch, serializes each workload/environment, and targets the `development` or `test` GitHub Environment.

Each Environment must define non-secret variables. The protected Environment's `AZURE_RESOURCE_GROUP` is authoritative and cannot be overridden by a dispatch input:

- `AZURE_CLIENT_ID`
- `AZURE_TENANT_ID`
- `AZURE_SUBSCRIPTION_ID`
- `AZURE_RESOURCE_GROUP`
- `AZURE_LOCATION` (optional; defaults to `eastus2`)
- `WORKLOAD_NAME` (used by drift; optional, defaults to `vibecode`)

Configure a federated credential for each Environment subject and grant its identity least privilege on only the corresponding nonproduction resource group. Do not configure client secrets.

## Drift validation

`drift-validation.yml` runs weekday Bicep what-if checks for `development` and `test`, using each Environment's OIDC identity and variables. It publishes the full what-if response and a compact drift summary without applying changes.
