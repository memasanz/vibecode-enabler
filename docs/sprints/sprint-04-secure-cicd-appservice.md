# Sprint 04 — Secure CI/CD and App Service

## Goal

Deliver reviewed generated applications to private Azure App Service.

## Scope

- GitHub issue/configuration PR automation.
- Pull-request build, test, dependency, security, schema, accessibility, and
  infrastructure validation.
- GitHub Actions OIDC, protected environments, concurrency, immutable action
  pins, and artifact provenance.
- VNet integration, private endpoint, private DNS, managed identity, Key Vault,
  Application Insights, Log Analytics, health probes, budgets, and lifecycle
  tags.
- Private runner or equivalent deployment path to the private SCM endpoint.

## Acceptance

- Merge of an approved development configuration triggers infrastructure and
  code deployment using that configuration rather than hardcoded parameters.
- `/healthz`, `/readyz`, and a browser smoke test pass through the approved
  access path.
- No public origin or long-lived deployment credential exists.

