# Private App Service MVP infrastructure

This directory contains centrally owned Bicep for the private-only Linux App Service MVP. Repository requests must map to reviewed parameters; users cannot submit arbitrary Bicep.

## Architecture

`main.bicep` is a resource-group-scope composition that deploys:

- a VNet with a dedicated `/26` subnet delegated to `Microsoft.Web/serverFarms`;
- a separate private endpoint subnet;
- a small Linux App Service plan (`B1` by default) and app with system-assigned identity;
- disabled public access, HTTPS-only traffic, TLS 1.2 minimum, disabled FTPS, and all outbound traffic routed through VNet integration;
- an App Service private endpoint, `privatelink.azurewebsites.net` private DNS zone, VNet link, and DNS zone group;
- a Log Analytics workspace, workspace-based Application Insights, and App Service platform diagnostic settings.

The monitoring endpoints remain public so Application Insights ingestion and operational queries work without an Azure Monitor Private Link Scope. Add AMPLS before disabling those endpoints in environments that require private monitoring.

## Files

```text
infra/
  main.bicep
  main.dev.bicepparam
  modules/
    app-service.bicep
    monitoring.bicep
    network.bicep
```

`main.dev.bicepparam` is a non-secret example. Use only lowercase letters, numbers, and hyphens for workload and environment names. Change the address prefixes if they overlap connected networks.

## Validate

Prerequisites: Azure CLI with Bicep and access to an Azure subscription.

```powershell
az bicep build --file .\infra\main.bicep
az bicep lint --file .\infra\main.bicep

$resourceGroup = 'rg-vibecode-dev'
az deployment group validate `
  --resource-group $resourceGroup `
  --template-file .\infra\main.bicep `
  --parameters .\infra\main.dev.bicepparam

az deployment group what-if `
  --resource-group $resourceGroup `
  --template-file .\infra\main.bicep `
  --parameters .\infra\main.dev.bicepparam
```

The resource group must already exist. Review `what-if` before deployment.

## Deploy

```powershell
$location = 'eastus2'
$resourceGroup = 'rg-vibecode-dev'

az group create --name $resourceGroup --location $location
az deployment group create `
  --name 'private-appservice-mvp' `
  --resource-group $resourceGroup `
  --template-file .\infra\main.bicep `
  --parameters .\infra\main.dev.bicepparam
```

No secret parameters or long-lived credentials are required. Use Microsoft Entra workload identity federation in automation.

## Post-deployment validation

Capture the app name from deployment outputs, then verify the controls:

```powershell
$appName = az deployment group show `
  --name 'private-appservice-mvp' `
  --resource-group $resourceGroup `
  --query 'properties.outputs.appServiceName.value' -o tsv

az webapp show --resource-group $resourceGroup --name $appName `
  --query '{publicNetworkAccess:publicNetworkAccess,httpsOnly:httpsOnly,identity:identity.principalId,vnetSubnet:virtualNetworkSubnetId}'

az network private-endpoint-connection list `
  --resource-group $resourceGroup `
  --name $appName `
  --type Microsoft.Web/sites `
  --query '[].{status:properties.privateLinkServiceConnectionState.status,groupIds:properties.groupIds}'

az monitor diagnostic-settings list --resource $(
  az webapp show --resource-group $resourceGroup --name $appName --query id -o tsv
)
```

From a VM or authorized client using DNS for the linked VNet, run:

```powershell
nslookup "$appName.azurewebsites.net"
nslookup "$appName.scm.azurewebsites.net"
```

Both names must resolve through `privatelink.azurewebsites.net` to the private endpoint IP. Test HTTPS from that private network. Direct internet access to the app and SCM endpoint must fail.

`WEBSITE_VNET_ROUTE_ALL=1` and the corresponding resource property route all application outbound traffic into the integration subnet. This template does not add a firewall or custom route table; production egress controls remain an enterprise networking input.

The nonproduction workflow builds the React portal and Python FastAPI service into one reviewed
zip package. Infrastructure deployment can run on a GitHub-hosted runner through ARM and OIDC,
but application deployment must reach the private SCM endpoint. Configure a self-hosted Linux
runner inside an authorized network with the `vibecode-private` label; the workflow never enables
public SCM access as a deployment shortcut.
