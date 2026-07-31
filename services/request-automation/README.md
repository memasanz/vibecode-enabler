# Request automation

Node 22 TypeScript HTTP service and CLI that validates an `Application` through
`@vibecode/contracts`, evaluates it through `@vibecode/policy`, and creates or
updates a structured issue and generated configuration pull request.

## Local mock mode

Mock mode needs no GitHub credentials and is intended for portal development.
From the repository root, `npm run dev` starts this service and the portal with
safe local defaults. No environment file or credentials are required.

To override defaults from this directory:

```powershell
Copy-Item .env.example .env
$env:AUTOMATION_MODE = "mock"
$env:GITHUB_REPOSITORY = "example/platform-config"
$env:PLATFORM_POLICY_PATH = "../../examples/platform-policy.json"
$env:MOCK_OUTPUT_DIR = "output/request-automation"
node dist/index.js serve
```

`POST /submit` writes `issue.md`, `application.json`, `pull-request.md`, and
`status.json` below the output directory and returns stable local HTTP URLs.
Artifacts are replaced on resubmission, so local end-to-end use is idempotent.

## HTTP API

- `GET /health` — readiness and active mode.
- `GET /policy` — the active, validated platform policy.
- `POST /submit` — `{ "requestId": "...", "application": { ... } }`.
- `GET /mock/status/{requestId}` — generated status in mock mode only.
- `GET /mock/artifacts/{requestId}/{application|issue|pull-request}` — local
  generated artifact and the relative URLs returned by mock submissions.

Requests and responses carry `X-Correlation-ID`. A safe caller value is
preserved; otherwise the service creates a UUID. Bodies are limited to 1 MiB.
Set `CORS_ORIGIN` to the portal's exact origin when browser access is required.
It defaults to the local Vite origin, `http://127.0.0.1:5173`.
Relative `PLATFORM_POLICY_PATH` values are resolved from the current directory,
then the service package and repository root, so workspace and root commands
behave consistently. Absolute paths are used exactly as supplied.

The CLI accepts the same envelope:

```powershell
node dist/index.js submit request.json
```

## GitHub App mode

Set `AUTOMATION_MODE=github`, the allowlisted `GITHUB_REPOSITORY` (`owner/repo`),
`GITHUB_APP_ID`, `GITHUB_INSTALLATION_ID`, and `GITHUB_PRIVATE_KEY`. The service
creates a short-lived installation-auth Octokit client; it never accepts an
installation or target repository from the submission payload.

Branch, configuration path, commit message, issue title, and PR title are
derived from the validated request ID and application identity. Existing
artifacts are found and updated. Contents are committed through the GitHub
Contents API with the current blob SHA; branches are never force-pushed.

### Least-privilege installation permissions

Install the App only on approved configuration repositories:

| Repository permission | Access | Purpose |
|---|---:|---|
| Metadata | Read | Verify the allowlisted repository and default branch |
| Contents | Read/write | Read refs/files and create normal generated commits |
| Issues | Read/write | Find, create, and update the structured request issue |
| Pull requests | Read/write | Find, create, and update the configuration PR |

No organization administration, Actions, deployments, secrets, environments,
members, or cloud permissions are required. Keep the private key in an approved
secret store, rotate it, and never log installation tokens.
`verifyWebhookSignature` is exported for future webhook consumers to
verify `X-Hub-Signature-256` over raw request bytes before parsing event data;
the MVP HTTP service does not expose a webhook endpoint.

## Validation and safety

- Unknown or invalid schema fields fail closed.
- Policy denial returns HTTP 422 before GitHub writeback.
- Request IDs and repository names use strict character allowlists.
- Git paths are generated only from normalized identities; caller paths are
  never used.
- Application JSON is canonicalized and JSON-encoded rather than interpolated
  into commands or templates.
- GitHub tokens remain in Octokit's in-memory installation authentication.

Run `npm test` and `npm run build` from this directory after dependencies are
restored by the workspace owner.
