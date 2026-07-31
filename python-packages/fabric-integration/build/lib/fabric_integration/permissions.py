"""Least-privilege permission declarations used by configuration objects."""

FABRIC_DEFAULT_SCOPE = "https://api.fabric.microsoft.com/.default"
POWER_BI_DEFAULT_SCOPE = "https://analysis.windows.net/powerbi/api/.default"

DATA_AGENT_DELEGATED_PERMISSIONS = ("DataAgent.Execute.All",)
FABRIC_IQ_DELEGATED_PERMISSIONS = ("Item.Execute.All", "Item.Read.All")
FABRIC_EMBED_PERMISSION = "Fabric.Embed"
FABRIC_EMBED_ITEM_READ_PERMISSIONS = frozenset({"KQLDashboard.Read.All", "Item.Read.All"})
WORKSPACE_DISCOVERY_PERMISSION = "Workspace.Read.All"
