@description('Container Apps environment default domain returned after environment provisioning.')
param defaultDomain string

@description('Container Apps environment static IP returned after environment provisioning.')
param staticIp string

@description('Resource ID of the virtual network linked to the private DNS zone.')
param virtualNetworkId string

@description('Prefix used for resource names.')
param namePrefix string

@description('Tags applied to resources.')
param tags object

resource privateDnsZone 'Microsoft.Network/privateDnsZones@2024-06-01' = {
  name: defaultDomain
  location: 'global'
  tags: tags
}

resource privateDnsZoneWildcard 'Microsoft.Network/privateDnsZones/A@2024-06-01' = {
  parent: privateDnsZone
  name: '*'
  properties: {
    ttl: 300
    aRecords: [
      {
        ipv4Address: staticIp
      }
    ]
  }
}

resource privateDnsZoneVnetLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2024-06-01' = {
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

output privateDnsZoneId string = privateDnsZone.id
