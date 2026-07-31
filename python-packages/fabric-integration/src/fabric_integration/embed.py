"""Microsoft Fabric Embed preview configuration."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum

from .permissions import (
    FABRIC_EMBED_ITEM_READ_PERMISSIONS,
    FABRIC_EMBED_PERMISSION,
    WORKSPACE_DISCOVERY_PERMISSION,
)
from .preview import PreviewFlags
from .validation import validate_uuid


class EmbedItemType(StrEnum):
    REAL_TIME_DASHBOARD = "KQLDashboard"


@dataclass(frozen=True, slots=True)
class EmbedConfig:
    workspace_id: str
    item_id: str
    item_type: EmbedItemType = EmbedItemType.REAL_TIME_DASHBOARD
    item_read_permission: str = "KQLDashboard.Read.All"
    discover_ids: bool = False
    preview: PreviewFlags = field(default_factory=PreviewFlags)

    def __post_init__(self) -> None:
        validate_uuid(self.workspace_id, "workspace_id")
        validate_uuid(self.item_id, "item_id")
        if not self.preview.fabric_embed:
            raise ValueError("Fabric Embed is preview; set preview.fabric_embed=True")
        if self.item_read_permission not in FABRIC_EMBED_ITEM_READ_PERMISSIONS:
            raise ValueError("unsupported Fabric Embed item-read permission")

    @property
    def delegated_permissions(self) -> tuple[str, ...]:
        permissions = [FABRIC_EMBED_PERMISSION, self.item_read_permission]
        if self.discover_ids:
            permissions.append(WORKSPACE_DISCOVERY_PERMISSION)
        return tuple(permissions)

    def to_client_config(self) -> dict[str, str]:
        return {
            "itemId": self.item_id,
            "workspaceId": self.workspace_id,
            "itemType": self.item_type.value,
        }
