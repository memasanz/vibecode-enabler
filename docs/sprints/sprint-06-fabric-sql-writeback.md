# Sprint 06 — Fabric SQL writeback

## Goal

Enable explicitly approved applications to write back through Fabric SQL with
least privilege and auditable controls.

## Scope

- Read-only remains the default.
- Separate writeback configuration and approval.
- Managed identity or delegated Entra authentication.
- Bounded repository/service layer; no arbitrary SQL from the browser or model.
- Allowlisted tables, columns, operations, validation, concurrency control,
  idempotency, and audit events.
- Private-link prerequisites and deployment validation.

## Acceptance

- Authorized insert and update operations succeed.
- Read-after-write confirms persistence.
- Deletes, DDL, cross-schema access, unapproved columns, and arbitrary SQL are
  denied.
- Revoking writeback permission makes the application read-only without a code
  change.

