@description('Azure region for App Service resources.')
param location string

@description('Prefix used for resource names.')
param namePrefix string

@description('Deterministic suffix used for globally unique names.')
param resourceToken string

@description('App Service plan SKU.')
param appServicePlanSku string

@description('Linux App Service runtime stack.')
param linuxFxVersion string

@description('Application startup command.')
param startupCommand string = ''

@description('Additional non-secret application settings.')
param additionalAppSettings object = {}

@description('Resource ID of the delegated App Service integration subnet.')
param integrationSubnetId string

@description('Resource ID of the private endpoint subnet.')
param privateEndpointSubnetId string

@description('Resource ID of the virtual network linked to private DNS.')
param virtualNetworkId string

@description('Resource ID of the Log Analytics workspace receiving platform diagnostics.')
param logAnalyticsWorkspaceId string

@description('Name of the workspace-based Application Insights component in this resource group.')
param applicationInsightsName string

@description('Tags applied to resources.')
param tags object

var appServiceName = take('${namePrefix}-${resourceToken}', 60)
var privateDnsZoneName = 'privatelink.azurewebsites.net'
var appServicePlanTier = startsWith(appServicePlanSku, 'P') ? 'PremiumV3' : 'Basic'
var baseAppSettings = [
  {
    name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
    value: applicationInsights.properties.ConnectionString
  }
  {
    name: 'WEBSITE_VNET_ROUTE_ALL'
    value: '1'
  }
  {
    name: 'SCM_DO_BUILD_DURING_DEPLOYMENT'
    value: 'true'
  }
]
var customAppSettings = [
  for setting in items(additionalAppSettings): {
    name: setting.key
    value: string(setting.value)
  }
]

resource applicationInsights 'Microsoft.Insights/components@2020-02-02' existing = {
  name: applicationInsightsName
}

resource appServicePlan 'Microsoft.Web/serverfarms@2024-11-01' = {
  name: 'asp-${namePrefix}'
  location: location
  kind: 'linux'
  tags: tags
  sku: {
    name: appServicePlanSku
    tier: appServicePlanTier
    size: appServicePlanSku
    capacity: 1
  }
  properties: {
    reserved: true
    zoneRedundant: false
  }
}

resource appService 'Microsoft.Web/sites@2024-11-01' = {
  name: appServiceName
  location: location
  kind: 'app,linux'
  tags: tags
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: appServicePlan.id
    httpsOnly: true
    publicNetworkAccess: 'Disabled'
    virtualNetworkSubnetId: integrationSubnetId
    outboundVnetRouting: {
      allTraffic: true
    }
    clientAffinityEnabled: false
    siteConfig: {
      linuxFxVersion: linuxFxVersion
      appCommandLine: startupCommand
      alwaysOn: true
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      scmMinTlsVersion: '1.2'
      http20Enabled: true
      remoteDebuggingEnabled: false
      detailedErrorLoggingEnabled: false
      httpLoggingEnabled: true
      requestTracingEnabled: true
      ipSecurityRestrictionsDefaultAction: 'Deny'
      scmIpSecurityRestrictionsUseMain: true
      scmIpSecurityRestrictionsDefaultAction: 'Deny'
      appSettings: concat(baseAppSettings, customAppSettings)
    }
  }
}

resource appServiceLogs 'Microsoft.Web/sites/config@2024-11-01' = {
  parent: appService
  name: 'logs'
  properties: {
    applicationLogs: {
      fileSystem: {
        level: 'Information'
      }
    }
    detailedErrorMessages: {
      enabled: false
    }
    failedRequestsTracing: {
      enabled: true
    }
    httpLogs: {
      fileSystem: {
        enabled: true
        retentionInDays: 3
        retentionInMb: 35
      }
    }
  }
}

resource privateEndpoint 'Microsoft.Network/privateEndpoints@2024-05-01' = {
  name: 'pe-${appServiceName}'
  location: location
  tags: tags
  properties: {
    subnet: {
      id: privateEndpointSubnetId
    }
    privateLinkServiceConnections: [
      {
        name: 'plsc-${appServiceName}'
        properties: {
          privateLinkServiceId: appService.id
          groupIds: [
            'sites'
          ]
        }
      }
    ]
  }
}

resource privateDnsZone 'Microsoft.Network/privateDnsZones@2024-06-01' = {
  name: privateDnsZoneName
  location: 'global'
  tags: tags
}

resource privateDnsZoneVirtualNetworkLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2024-06-01' = {
  parent: privateDnsZone
  name: 'link-${namePrefix}'
  location: 'global'
  tags: tags
  properties: {
    registrationEnabled: false
    virtualNetwork: {
      id: virtualNetworkId
    }
  }
}

resource privateDnsZoneGroup 'Microsoft.Network/privateEndpoints/privateDnsZoneGroups@2024-05-01' = {
  parent: privateEndpoint
  name: 'default'
  properties: {
    privateDnsZoneConfigs: [
      {
        name: 'app-service'
        properties: {
          privateDnsZoneId: privateDnsZone.id
        }
      }
    ]
  }
}

resource appServiceDiagnosticSettings 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'send-to-log-analytics'
  scope: appService
  properties: {
    workspaceId: logAnalyticsWorkspaceId
    logs: [
      {
        categoryGroup: 'allLogs'
        enabled: true
      }
    ]
    metrics: [
      {
        category: 'AllMetrics'
        enabled: true
      }
    ]
  }
}

output appServiceName string = appService.name
output appServiceId string = appService.id
output appServiceManagedIdentityPrincipalId string = appService.identity.principalId
output appServicePlanId string = appServicePlan.id
output privateEndpointId string = privateEndpoint.id
output privateDnsZoneId string = privateDnsZone.id
