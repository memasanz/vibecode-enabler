# VibeCode guided portal

React + Vite frontend for creating a versioned `Application` request. The portal progressively
collects identity/source, hosting, ingress, Fabric data access, lifecycle, authorized design
reference, and visualization intent. It validates with `@vibecode/contracts`, evaluates platform
policy, explains cost/security implications, previews JSON, and submits through a client boundary.

## Run locally

From the repository root, after workspace dependencies are installed:

```powershell
npm run dev
```

Local mode requires no credentials. The portal connects to the request automation service at
`http://127.0.0.1:3001`, which persists mock issue, application, PR, and status artifacts.
Vite listens on `http://127.0.0.1:5173`.

## Configuration

Create `apps/portal/.env.local` when needed:

```text
VITE_POLICY_API_URL=https://platform.example.com/api/policy
VITE_REQUEST_AUTOMATION_URL=https://platform.example.com/api/requests/submit
```

- With no URLs, the portal uses the local service on `127.0.0.1:3001`.
- A configured policy API receives `POST {policy-url}/validate` for independent validation.

The automation request body is `{ "requestId": "...", "application": Application }`. Endpoints return the
`AutomationResult` shape in `src/lib/clients.ts`. Authentication should be provided by the hosting
environment; credentials must never be placed in form fields or committed environment files.

## Validation

```powershell
npm run typecheck --workspace @vibecode/portal
npm run test --workspace @vibecode/portal
npm run build --workspace @vibecode/portal
```

Component tests cover progressive disclosure, authorization acknowledgement, and JSON review.
Unit tests cover contract mapping, governed visualization guarantees, and policy errors.

## Safety and accessibility

The portal does not accept infrastructure, workflow, or shell content and submission does not
deploy. Design reference analysis is restricted to explicitly authorized public HTTPS pages and
derives cues without copying customer HTML, CSS, text, images, logos, fonts, or trade dress.
Semantic fields, keyboard focus, responsive layouts, live error/result regions, and plain-language
guidance support accessible use.
