using './main.bicep'

param workloadName = 'vibecode'
param environmentName = 'dev'
param location = 'eastus2'
param applicationConfig = 'app-service'
param linuxFxVersion = 'PYTHON|3.12'
param startupCommand = 'python -m uvicorn data_agent_api.app:app --host 0.0.0.0 --port 8000'
param additionalAppSettings = {
  DATA_AGENT_PROVIDER: 'copilot'
  DATA_AGENT_MAX_FILE_BYTES: '10485760'
  DATA_AGENT_MAX_ROWS: '100000'
  DATA_AGENT_MAX_COLUMNS: '256'
  DATA_AGENT_SESSION_TTL_SECONDS: '3600'
  DATA_AGENT_CORS_ORIGINS: ''
  PORTAL_DIST_DIR: 'apps/portal/dist'
}
param appServicePlanSku = 'B1'
param virtualNetworkAddressPrefix = '10.20.0.0/24'
param integrationSubnetAddressPrefix = '10.20.0.0/26'
param privateEndpointSubnetAddressPrefix = '10.20.0.64/27'
param logRetentionInDays = 30
param tags = {
  application: 'vibecode'
  environment: 'dev'
  owner: 'platform-team'
}
