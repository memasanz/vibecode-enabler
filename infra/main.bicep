targetScope = 'resourceGroup'

@description('Short workload name. Use lowercase letters, numbers, and hyphens.')
@minLength(2)
@maxLength(20)
param workloadName string

@description('Deployment environment name, such as dev, test, or prod.')
@minLength(2)
@maxLength(10)
param environmentName string

@description('Azure region for all regional resources.')
param location string = resourceGroup().location

@description('Linux App Service runtime stack. Only used when applicationConfig is app-service.')
@allowed([
  'DOTNETCORE|8.0'
  'NODE|22-lts'
  'PYTHON|3.12'
  'JAVA|21-java21'
])
param linuxFxVersion string = 'DOTNETCORE|8.0'

@description('Application startup command. Only used when applicationConfig is app-service.')
param startupCommand string = ''

@description('Additional non-secret application settings (App Service) or environment variables (Container Apps).')
param additionalAppSettings object = {}

@description('App Service plan SKU. B1 is the smallest tier supporting VNet integration and private endpoints. Only used when applicationConfig is app-service.')
@allowed([
  'B1'
  'P0v3'
  'P1v3'
])
param appServicePlanSku string = 'B1'

@description('Hosting model. Controls whether App Service or Container Apps infrastructure is deployed.')
@allowed([
  'app-service'
  'container-apps'
])
param applicationConfig string = 'app-service'

@description('Container image reference. Only used when applicationConfig is container-apps.')
param containerImage string = 'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'

@description('Container port. Only used when applicationConfig is container-apps.')
param containerPort int = 8000

@description('Minimum container replicas. Set 0 for scale-to-zero. Only used when applicationConfig is container-apps.')
@minValue(0)
@maxValue(10)
param minReplicas int = 1

@description('Maximum container replicas. Only used when applicationConfig is container-apps.')
@minValue(1)
@maxValue(10)
param maxReplicas int = 3

@description('CPU cores per replica. Only used when applicationConfig is container-apps.')
@allowed([
  '0.25'
  '0.5'
  '1.0'
  '2.0'
])
param containerCpu string = '0.5'

@description('Memory per replica. Must form a valid CPU/memory pair. Only used when applicationConfig is container-apps.')
@allowed([
  '0.5Gi'
  '1.0Gi'
  '2.0Gi'
  '4.0Gi'
])
param containerMemory string = '1.0Gi'

@description('Container Apps Environment infrastructure subnet. Minimum /27. Only used when applicationConfig is container-apps.')
param containerAppsSubnetAddressPrefix string = '10.20.0.96/27'

@description('Virtual network address space.')
param virtualNetworkAddressPrefix string = '10.20.0.0/24'

@description('Dedicated App Service VNet integration subnet. A /26 is recommended.')
param integrationSubnetAddressPrefix string = '10.20.0.0/26'

@description('Dedicated private endpoint subnet.')
param privateEndpointSubnetAddressPrefix string = '10.20.0.64/27'

@description('Log Analytics retention period in days.')
@minValue(30)
@maxValue(730)
param logRetentionInDays int = 30

@description('Additional tags applied to all resources.')
param tags object = {}

var normalizedWorkloadName = replace(replace(toLower(workloadName), '_', '-'), ' ', '-')
var normalizedEnvironmentName = replace(replace(toLower(environmentName), '_', '-'), ' ', '-')
var resourceToken = uniqueString(
  subscription().id,
  resourceGroup().id,
  normalizedWorkloadName,
  normalizedEnvironmentName
)
var namePrefix = '${normalizedWorkloadName}-${normalizedEnvironmentName}'
var resourceTags = union(
  {
    workload: normalizedWorkloadName
    environment: normalizedEnvironmentName
    'managed-by': 'bicep'
  },
  tags
)

module network './modules/network.bicep' = {
  name: 'network-${resourceToken}'
  params: {
    location: location
    namePrefix: namePrefix
    virtualNetworkAddressPrefix: virtualNetworkAddressPrefix
    integrationSubnetAddressPrefix: integrationSubnetAddressPrefix
    privateEndpointSubnetAddressPrefix: privateEndpointSubnetAddressPrefix
    enableContainerApps: applicationConfig == 'container-apps'
    containerAppsSubnetAddressPrefix: containerAppsSubnetAddressPrefix
    tags: resourceTags
  }
}

module monitoring './modules/monitoring.bicep' = {
  name: 'monitoring-${resourceToken}'
  params: {
    location: location
    namePrefix: namePrefix
    logRetentionInDays: logRetentionInDays
    tags: resourceTags
  }
}

module appService './modules/app-service.bicep' = if (applicationConfig == 'app-service') {
  name: 'app-service-${resourceToken}'
  params: {
    location: location
    namePrefix: namePrefix
    resourceToken: resourceToken
    appServicePlanSku: appServicePlanSku
    linuxFxVersion: linuxFxVersion
    startupCommand: startupCommand
    additionalAppSettings: additionalAppSettings
    integrationSubnetId: network.outputs.integrationSubnetId
    privateEndpointSubnetId: network.outputs.privateEndpointSubnetId
    virtualNetworkId: network.outputs.virtualNetworkId
    logAnalyticsWorkspaceId: monitoring.outputs.logAnalyticsWorkspaceId
    applicationInsightsName: monitoring.outputs.applicationInsightsName
    tags: resourceTags
  }
}

module containerApp './modules/container-app.bicep' = if (applicationConfig == 'container-apps') {
  name: 'container-app-${resourceToken}'
  params: {
    location: location
    namePrefix: namePrefix
    resourceToken: resourceToken
    containerImage: containerImage
    containerPort: containerPort
    minReplicas: minReplicas
    maxReplicas: maxReplicas
    containerCpu: containerCpu
    containerMemory: containerMemory
    additionalEnvVars: additionalAppSettings
    containerAppsSubnetId: network.outputs.containerAppsSubnetId
    logAnalyticsWorkspaceId: monitoring.outputs.logAnalyticsWorkspaceId
    logAnalyticsWorkspaceName: monitoring.outputs.logAnalyticsWorkspaceName
    applicationInsightsName: monitoring.outputs.applicationInsightsName
    tags: resourceTags
  }
}

module containerAppDns './modules/container-app-dns.bicep' = if (applicationConfig == 'container-apps') {
  name: 'container-app-dns-${resourceToken}'
  params: {
    defaultDomain: containerApp!.outputs.containerAppEnvironmentDefaultDomain
    staticIp: containerApp!.outputs.containerAppEnvironmentStaticIp
    virtualNetworkId: network.outputs.virtualNetworkId
    namePrefix: namePrefix
    tags: resourceTags
  }
}

output hostingPlatform string = applicationConfig

// App Service outputs (populated when applicationConfig is app-service)
output appServiceName string = applicationConfig == 'app-service' ? appService!.outputs.appServiceName : ''
output appServiceId string = applicationConfig == 'app-service' ? appService!.outputs.appServiceId : ''
output appServiceManagedIdentityPrincipalId string = applicationConfig == 'app-service' ? appService!.outputs.appServiceManagedIdentityPrincipalId : ''
output appServicePlanId string = applicationConfig == 'app-service' ? appService!.outputs.appServicePlanId : ''

// Container App outputs (populated when applicationConfig is container-apps)
output containerAppName string = applicationConfig == 'container-apps' ? containerApp!.outputs.containerAppName : ''
output containerAppId string = applicationConfig == 'container-apps' ? containerApp!.outputs.containerAppId : ''
output containerAppManagedIdentityPrincipalId string = applicationConfig == 'container-apps' ? containerApp!.outputs.containerAppManagedIdentityPrincipalId : ''
output containerAppEnvironmentId string = applicationConfig == 'container-apps' ? containerApp!.outputs.containerAppEnvironmentId : ''
output containerAppFqdn string = applicationConfig == 'container-apps' ? containerApp!.outputs.containerAppFqdn : ''

// Shared outputs (always populated)
output virtualNetworkId string = network.outputs.virtualNetworkId
output integrationSubnetId string = network.outputs.integrationSubnetId
output privateEndpointSubnetId string = network.outputs.privateEndpointSubnetId
output privateEndpointId string = applicationConfig == 'app-service' ? appService!.outputs.privateEndpointId : ''
output privateDnsZoneId string = applicationConfig == 'app-service' ? appService!.outputs.privateDnsZoneId : containerAppDns!.outputs.privateDnsZoneId
output logAnalyticsWorkspaceId string = monitoring.outputs.logAnalyticsWorkspaceId
output applicationInsightsId string = monitoring.outputs.applicationInsightsId
