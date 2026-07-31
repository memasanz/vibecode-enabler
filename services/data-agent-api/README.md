# Data Agent API

FastAPI backend for the agentic data workspace. It keeps uploaded datasets in
isolated, expiring in-memory sessions and exposes React-friendly APIs for
bounded CSV/JSON/JSONL/XLSX upload, deterministic profiling and visualization
proposals, proposal decisions, typed read-only aggregates, and SSE chat.

## Security model

- A server-generated `X-Session-Token` authorizes one workspace/session.
- Upload bytes, rows, columns, cells, dataset count, sessions, expiry, chat,
  aggregate scans, result rows, result bytes, and query time are bounded.
- Aggregate requests are validated Pydantic contracts. Arbitrary SQL, Python,
  shell, filesystem, and network execution are not exposed.
- PII-like sample values are redacted. Copilot receives only a privacy-reduced
  profile, redacted sample, deterministic proposals, and bounded aggregates.
- Uploaded content is always treated as untrusted data. Prompt-injection and
  data-exfiltration requests are blocked before provider invocation.
- Provider credentials remain server-side and are never returned to browsers.

In-memory storage is suitable for a single process. Production scale-out should
replace `WorkspaceStore` with an encrypted, TTL-aware shared store while
preserving the authorization boundary.

## Run locally

Python 3.12+:

```powershell
cd services\data-agent-api
python -m venv .venv
.\.venv\Scripts\python -m pip install `
  -e "..\..\python-packages\data-profiler" `
  -e "..\..\python-packages\visualization-recommender" `
  -e "..\..\python-packages\fabric-integration" `
  -e ".[test]"
.\.venv\Scripts\python -m uvicorn data_agent_api.app:app --reload
```

The Copilot coding-agent provider is the deployment default. Set
`DATA_AGENT_PROVIDER=local` only for credential-free tests or offline demos.
Create a session with `POST /v1/workspaces/{workspace_id}/sessions`, then send
the returned token as `X-Session-Token` on all session operations. OpenAPI is at
`http://127.0.0.1:8000/docs`.

## GitHub Copilot SDK coding-agent provider

```powershell
python -m pip install -e ".[copilot]"
python -m copilot download-runtime
$env:DATA_AGENT_PROVIDER = "copilot"
python -m uvicorn data_agent_api.app:app --reload
```

Authentication uses the official SDK/CLI server environment. Do not place
GitHub tokens in the React client. The adapter creates one streaming `CopilotClient` session per authorized API
session. The agent reads the current dashboard model, reasons over the
privacy-reduced profile and bounded aggregates, chooses visualizations, and
edits the generated application through `get_dashboard` and `edit_dashboard`.
The browser applies those structured edits immediately and the same model is
used to generate the React configuration submitted in the PR.

The permission handler approves only `profile_dataset`,
`recommend_visualizations`, `aggregate_query`, `get_dashboard`, and
`edit_dashboard` once. It never uses `approve_all`, arbitrary shell execution,
or unrestricted repository writes.

`FabricProviderAdapter` and `FabricDataAgentAdapter` form a credential-free
surface over the existing `fabric-integration` contracts. Endpoint, provider,
and delegated token provider must be injected by a host; this service includes
no live Fabric credentials.

## Test

```powershell
cd services\data-agent-api
python -m pytest
```
