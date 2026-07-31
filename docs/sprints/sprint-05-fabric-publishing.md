# Sprint 05 — Fabric application publishing

## Goal

Package the canonical generated web application as a Microsoft Fabric
application without changing the authoring model.

## Scope

- Fabric workload/app manifest adapter.
- Frontend asset packaging, environment configuration, permission declaration,
  and preview flags.
- CI validation and `.nupkg` artifact generation.
- Tenant-admin installation and workspace publishing runbook.

## Acceptance

- The same generated site used by App Service is packaged successfully.
- The package passes schema and content validation.
- Environment-specific identifiers and permissions are injected at publish
  time rather than embedded in source.

