# Fabric integration contracts

Typed Python configuration and provider protocols for local development of:

- Published Fabric Data Agent endpoints (delegated user auth by default).
- Fabric IQ endpoints (preview, delegated/OBO only).
- Fabric Embed (preview; currently Real-Time Dashboard / `KQLDashboard` only).
- Extensibility Toolkit workload manifests and entry points.

The package has no Azure SDK dependency and performs no live calls. Applications inject a
`TokenProvider`; configuration objects never accept or store access tokens. The included mock
providers are deterministic and local-only.

## Prerequisites and current limitations

- A suitable Fabric license and active capacity. Data Agent service-principal preview requires
  paid F2+ (or eligible Premium capacity); Fabric Embed requires an F SKU or supported trial.
- The target Fabric item must be published, and callers must have access to the workspace, item,
  and every underlying data source.
- Delegated user/OBO is the default and required for Fabric IQ and Fabric Embed. Configure the
  least-privileged declared permissions and tenant/admin consent where required.
- Data Agent service-principal authentication is preview-only, must be explicitly enabled, and
  requires tenant settings plus workspace/data-source access. It is not Fabric IQ app-only auth.
- Fabric IQ is currently preview. Treat its contracts as changeable; VNet/private-network
  connectivity is not currently supported for Fabric IQ connections in this scaffold.
- Fabric Embed preview currently supports only Real-Time Dashboards and requires delegated
  `Fabric.Embed` plus `KQLDashboard.Read.All` (or broader `Item.Read.All`). Add
  `Workspace.Read.All` only when discovering IDs.
- Extensibility Toolkit workloads are web apps hosted by you and loaded by Fabric in an iFrame.
  They require an Entra app, host-reachable HTTPS endpoint, manifest package (`BE`/`FE`), declared
  permissions and entry points, and publishing-compliant verified-domain hosting.

## Test

```powershell
$env:PYTHONPATH = "src"
python -m unittest discover -s tests -v
```
