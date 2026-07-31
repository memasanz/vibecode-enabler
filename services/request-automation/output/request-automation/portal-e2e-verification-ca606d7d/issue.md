<!-- vibecode-request:portal-e2e-verification -->
## Application request

| Field | Value |
|---|---|
| Request ID | `portal-e2e-verification` |
| Application | `claims\-assistant` |
| Owner | Claims Engineering (claims\-engineering&\#64;example\.com) |
| Environment | `development` |
| Hosting | `appService` |
| Ingress | `privateOnly` |
| Data mode | `none` |
| Region | `eastus2` |
| Resource profile | `small` |
| Correlation ID | `ab52cab5-511f-4f25-83b8-37f2fd382b13` |

Internal assistant with no business\-data connection\.

### Labels

- cost\-center: cc\-1042
- data\-classification: internal

### Machine-readable request

    {
      "requestId": "portal-e2e-verification",
      "application": {
        "apiVersion": "vibecode.platform/v1",
        "kind": "Application",
        "metadata": {
          "name": "claims-assistant",
          "displayName": "Claims Assistant",
          "description": "Internal assistant with no business-data connection.",
          "owner": {
            "team": "Claims Engineering",
            "contact": "claims-engineering@example.com"
          },
          "costCenter": "cc-1042",
          "dataClassification": "internal",
          "labels": {
            "cost-center": "cc-1042",
            "data-classification": "internal"
          }
        },
        "source": {
          "repository": "https://github.com/example/claims-assistant",
          "ref": "refs/heads/main",
          "path": "src",
          "build": {
            "strategy": "source",
            "runtime": "dotnet"
          }
        },
        "hosting": {
          "platform": "appService"
        },
        "ingress": {
          "mode": "privateOnly"
        },
        "data": {
          "mode": "none"
        },
        "environment": "development",
        "region": "eastus2",
        "resourceProfile": "small",
        "sloProfile": "Sandbox",
        "egressProfile": "restricted-web",
        "lifecycle": {
          "stage": "active",
          "reviewBy": "2026-10-30"
        }
      }
    }
