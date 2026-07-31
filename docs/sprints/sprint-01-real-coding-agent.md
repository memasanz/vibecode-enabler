# Sprint 01 — Real frontend coding agent

## Goal

Replace fixed-template editing with real application source generation and a
build-backed iframe preview.

## Scope

- Isolated per-session source workspace.
- Allowlisted React, TypeScript, HTML, CSS, JSON, and asset-manifest writes.
- No arbitrary shell tool exposed to the model.
- Deterministic dependency allowlist and lockfile handling.
- Build service with bounded CPU, memory, time, output, and file count.
- Sandboxed iframe that loads the built artifact.
- Build digest handshake; confirmation occurs only after the iframe renders the
  new digest.
- Existing structured chart/data model remains the trusted data boundary.

## Acceptance

- The agent can add pages, navigation, sections, forms, typography, layout,
  charts, tables, and responsive behavior.
- A syntax error produces actionable diagnostics and no false "applied" state.
- Generated code cannot access parent cookies, storage, DOM, private networks,
  or unapproved external resources.

