@description('Azure region for regional resources.')
param location string

@description('Prefix used for resource names.')
param namePrefix string

@description('Virtual network address space.')
param virtualNetworkAddressPrefix string

@description('App Service VNet integration subnet address prefix.')
param integrationSubnetAddressPrefix string

@description('Private endpoint subnet address prefix.')
param privateEndpointSubnetAddressPrefix string

@description('Enable Container Apps subnet. Set true when applicationConfig is container-apps.')
param enableContainerApps bool = false

@description('Container Apps Environment infrastructure subnet. Minimum /27 for workload-profiles environment type.')
param containerAppsSubnetAddressPrefix string = '10.20.0.96/27'

@description('Tags applied to resources.')
param tags object

resource virtualNetwork 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-${namePrefix}'
  location: location
  tags: tags
  properties: {
    addressSpace: {
      addressPrefixes: [
        virtualNetworkAddressPrefix
      ]
    }
  }
}

resource integrationSubnet 'Microsoft.Network/virtualNetworks/subnets@2024-05-01' = {
  parent: virtualNetwork
  name: 'snet-appservice-integration'
  properties: {
    addressPrefix: integrationSubnetAddressPrefix
    delegations: [
      {
        name: 'app-service-delegation'
        properties: {
          serviceName: 'Microsoft.Web/serverFarms'
        }
      }
    ]
  }
}

resource privateEndpointSubnet 'Microsoft.Network/virtualNetworks/subnets@2024-05-01' = {
  parent: virtualNetwork
  name: 'snet-private-endpoints'
  dependsOn: [
    integrationSubnet
  ]
  properties: {
    addressPrefix: privateEndpointSubnetAddressPrefix
    privateEndpointNetworkPolicies: 'Disabled'
  }
}

resource containerAppsSubnet 'Microsoft.Network/virtualNetworks/subnets@2024-05-01' = if (enableContainerApps) {
  parent: virtualNetwork
  name: 'snet-container-apps'
  dependsOn: [
    privateEndpointSubnet
  ]
  properties: {
    addressPrefix: containerAppsSubnetAddressPrefix
    delegations: [
      {
        name: 'container-apps-delegation'
        properties: {
          serviceName: 'Microsoft.App/environments'
        }
      }
    ]
  }
}

output virtualNetworkId string = virtualNetwork.id
output virtualNetworkName string = virtualNetwork.name
output integrationSubnetId string = integrationSubnet.id
output privateEndpointSubnetId string = privateEndpointSubnet.id
output containerAppsSubnetId string = enableContainerApps ? containerAppsSubnet.id : ''
