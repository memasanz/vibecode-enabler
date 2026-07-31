# Fabric app declarative scaffold

This scaffold mirrors the Extensibility Toolkit package split. The
`prepare-fabric-app.yml` workflow replaces every `{{...}}` placeholder, validates the package
structure and syntax, and emits a bounded `.nupkg` deployment artifact. It does not acquire
credentials or call Fabric.

- `BE/WorkloadManifest.xml`: workload identity, FERemote hosting and frontend endpoint.
- `BE/VibeCodeItem.xml`: contributed item type metadata.
- `FE/Product.json`: portal product metadata and entry point.
- `FE/VibeCodeItem.json`: item creation/open routes.
- `permissions.json`: delegated permissions expected by adjacent integrations.
- `preview-flags.json`: explicit opt-ins; service-principal remains off by default.

Production hosting must be HTTPS and use a permitted subdomain of the verified Entra domain.
Fabric hosts the workload UI in an iFrame; routes declared here must exist in the hosted web app.

Microsoft currently requires internal workload packages to be uploaded and published by a tenant
administrator through the Fabric Admin Portal. The workflow intentionally stops at the reviewed
package artifact rather than storing admin credentials or claiming an unsupported unattended
publication path.
