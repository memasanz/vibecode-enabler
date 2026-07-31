import type { Application } from "@vibecode/contracts";

import type { PolicyResult, RequestCoordinates } from "./types.js";

function markdown(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/@/gu, "&#64;")
    .replace(/([\\`*_[\]{}()#+.!|-])/gu, "\\$1");
}

export function renderIssue(
  requestId: string,
  application: Application,
  coordinates: RequestCoordinates,
  correlationId: string,
): string {
  const labels = Object.entries(application.metadata.labels ?? {})
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `- ${markdown(key)}: ${markdown(value)}`)
    .join("\n");
  const machineReadableRequest = JSON.stringify(
    { requestId, application },
    null,
    2,
  )
    .split("\n")
    .map((line) => `    ${line}`)
    .join("\n");
  return `${coordinates.marker}
## Application request

| Field | Value |
|---|---|
| Request ID | \`${requestId}\` |
| Application | \`${markdown(application.metadata.name)}\` |
| Owner | ${markdown(application.metadata.owner.team)} (${markdown(application.metadata.owner.contact)}) |
| Environment | \`${application.environment}\` |
| Hosting | \`${application.hosting.platform}\` |
| Ingress | \`${application.ingress.mode}\` |
| Data mode | \`${application.data.mode}\` |
| Region | \`${application.region}\` |
| Resource profile | \`${application.resourceProfile}\` |
| Correlation ID | \`${correlationId}\` |

${markdown(application.metadata.description ?? "No description supplied.")}

${labels ? `### Labels\n\n${labels}\n` : ""}
### Machine-readable request

${machineReadableRequest}
`;
}

export function renderPullRequest(
  requestId: string,
  application: Application,
  coordinates: RequestCoordinates,
  policy: PolicyResult,
  issueUrl: string,
  correlationId: string,
  configurationSha256: string,
): string {
  return `${coordinates.marker}
Generated configuration for request \`${requestId}\`.

- Source issue: ${issueUrl}
- Configuration: \`${coordinates.configurationPath}\`
- Configuration SHA-256: \`${configurationSha256}\`
- Policy: ${policy.allowed ? "allowed" : "denied"}
- Hosting / ingress: \`${application.hosting.platform}\` / \`${application.ingress.mode}\`
- Data / classification: \`${application.data.mode}\` / \`${application.metadata.dataClassification}\`
- Region / resource / SLO: \`${application.region}\` / \`${application.resourceProfile}\` / \`${application.sloProfile}\`
- Lifecycle review: \`${application.lifecycle.reviewBy}\`
- Correlation ID: \`${correlationId}\`

## Deployment and rollback

Merging records approved desired state; protected validation and deployment workflows remain responsible for preview and apply. Roll back by reverting this generated configuration commit and running the same protected validation/deployment path.
`;
}
