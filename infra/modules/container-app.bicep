@description('Azure region for Container App resources.')
param location string

@description('Prefix used for resource names.')
param namePrefix string

@description('Deterministic suffix used for globally unique names.')
param resourceToken string

@description('Container image reference (e.g. mcr.microsoft.com/azuredocs/containerapps-helloworld:latest).')
param containerImage string = 'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'

@description('Port the container listens on.')
@minValue(1)
@maxValue(65535)
param containerPort int = 8000

@description('Minimum container replicas. Set 0 to enable scale-to-zero.')
@minValue(0)
@maxValue(10)
param minReplicas int = 1

@description('Maximum container replicas.')
@minValue(1)
@maxValue(10)
param maxReplicas int = 3

@description('CPU cores per replica as a decimal string.')
@allowed([
  '0.25'
  '0.5'
  '1.0'
  '2.0'
])
param containerCpu string = '0.5'

@description('Memory per replica (e.g. "0.5Gi"). Must form a valid CPU/memory pair.')
@allowed([
  '0.5Gi'
  '1.0Gi'
  '2.0Gi'
  '4.0Gi'
])
param containerMemory string = '1.0Gi'

@description('Additional non-secret environment variables passed to the container.')
param additionalEnvVars object = {}

@description('Resource ID of the subnet delegated to Microsoft.App/environments.')
param containerAppsSubnetId string

@description('Resource ID of the Log Analytics workspace receiving platform diagnostics.')
param logAnalyticsWorkspaceId string

@description('Name of the Log Analytics workspace (used to retrieve shared key for log ingestion).')
param logAnalyticsWorkspaceName string

@description('Name of the Application Insights component in this resource group.')
param applicationInsightsName string

@description('Tags applied to resources.')
param tags object

var containerAppEnvName = 'cae-${namePrefix}'
var containerAppName = take('ca-${namePrefix}-${resourceToken}', 32)

var baseEnvVars = [
  {
    name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
    value: applicationInsights.properties.ConnectionString
  }
]

var customEnvVars = [for setting in items(additionalEnvVars): {
  name: setting.key
  value: string(setting.value)
}]

resource logAnalyticsWorkspace 'Microsoft.OperationalInsights/workspaces@2023-09-01' existing = {
  name: logAnalyticsWorkspaceName
}

resource applicationInsights 'Microsoft.Insights/components@2020-02-02' existing = {
  name: applicationInsightsName
}

// Workload-profiles environment: supports /27 subnet (vs. /23 for Consumption-only).
// internal:true means no public IP — inbound traffic requires private DNS resolution.
resource containerAppEnvironment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: containerAppEnvName
  location: location
  tags: tags
  properties: {
    vnetConfiguration: {
      internal: true
      infrastructureSubnetId: containerAppsSubnetId
    }
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalyticsWorkspace.properties.customerId
        sharedKey: logAnalyticsWorkspace.listKeys().primarySharedKey
      }
    }
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

resource containerApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: containerAppName
  location: location
  tags: tags
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    workloadProfileName: 'Consumption'
    managedEnvironmentId: containerAppEnvironment.id
    configuration: {
      ingress: {
        external: false
        targetPort: containerPort
        transport: 'auto'
        allowInsecure: false
      }
    }
    template: {
      containers: [
        {
          name: 'app'
          image: containerImage
          resources: {
            cpu: json(containerCpu)
            memory: containerMemory
          }
          env: concat(baseEnvVars, customEnvVars)
        }
      ]
      scale: {
        minReplicas: minReplicas
        maxReplicas: maxReplicas
      }
    }
  }
}

resource containerAppEnvDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'send-to-log-analytics'
  scope: containerAppEnvironment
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

output containerAppName string = containerApp.name
output containerAppId string = containerApp.id
output containerAppManagedIdentityPrincipalId string = containerApp.identity.principalId
output containerAppEnvironmentId string = containerAppEnvironment.id
output containerAppEnvironmentName string = containerAppEnvironment.name
output containerAppFqdn string = containerApp.properties.configuration.ingress.fqdn
output containerAppEnvironmentDefaultDomain string = containerAppEnvironment.properties.defaultDomain
output containerAppEnvironmentStaticIp string = containerAppEnvironment.properties.staticIp
