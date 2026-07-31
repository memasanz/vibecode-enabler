"""Typed, credential-free contracts for Microsoft Fabric integrations."""

from .agents import (
    AgentEndpointConfig,
    AgentEndpointKind,
    AgentRequest,
    AgentResponse,
    AuthMode,
    FabricAgentProvider,
    FabricIqItemType,
    MockFabricAgentProvider,
)
from .auth import TokenProvider, TokenRequest
from .embed import EmbedConfig, EmbedItemType
from .extensibility import EntryPoint, WorkloadManifest
from .preview import PreviewFlags

__all__ = [
    "AgentEndpointConfig",
    "AgentEndpointKind",
    "AgentRequest",
    "AgentResponse",
    "AuthMode",
    "EmbedConfig",
    "EmbedItemType",
    "EntryPoint",
    "FabricAgentProvider",
    "FabricIqItemType",
    "MockFabricAgentProvider",
    "PreviewFlags",
    "TokenProvider",
    "TokenRequest",
    "WorkloadManifest",
]
