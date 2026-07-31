"""Published Fabric Data Agent and Fabric IQ endpoint contracts."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Mapping, Protocol, runtime_checkable
from urllib.parse import urlparse

from .auth import TokenProvider, TokenRequest
from .permissions import (
    DATA_AGENT_DELEGATED_PERMISSIONS,
    FABRIC_DEFAULT_SCOPE,
    FABRIC_IQ_DELEGATED_PERMISSIONS,
    POWER_BI_DEFAULT_SCOPE,
)
from .preview import PreviewFlags
from .validation import validate_https_url, validate_uuid


class AgentEndpointKind(StrEnum):
    DATA_AGENT = "data-agent"
    FABRIC_IQ = "fabric-iq"


class AuthMode(StrEnum):
    DELEGATED_USER = "delegated-user"
    SERVICE_PRINCIPAL = "service-principal"


class FabricIqItemType(StrEnum):
    DATA_AGENT = "data-agent"
    ONTOLOGY = "ontology"
    SEMANTIC_MODEL = "semantic-model"


@dataclass(frozen=True, slots=True)
class AgentEndpointConfig:
    endpoint_url: str
    workspace_id: str
    item_id: str
    kind: AgentEndpointKind = AgentEndpointKind.DATA_AGENT
    auth_mode: AuthMode = AuthMode.DELEGATED_USER
    iq_item_type: FabricIqItemType = FabricIqItemType.DATA_AGENT
    preview: PreviewFlags = field(default_factory=PreviewFlags)

    def __post_init__(self) -> None:
        validate_https_url(self.endpoint_url, "endpoint_url")
        validate_uuid(self.workspace_id, "workspace_id")
        validate_uuid(self.item_id, "item_id")
        path = urlparse(self.endpoint_url).path.lower()
        if "/workspaces/" in path:
            if self.workspace_id.lower() not in path:
                raise ValueError("endpoint_url workspace ID does not match workspace_id")
            if self.item_id.lower() not in path:
                raise ValueError("endpoint_url item ID does not match item_id")
        if self.kind is AgentEndpointKind.FABRIC_IQ and not self.preview.fabric_iq:
            raise ValueError("Fabric IQ is preview; set preview.fabric_iq=True")
        if self.auth_mode is AuthMode.SERVICE_PRINCIPAL:
            if self.kind is AgentEndpointKind.FABRIC_IQ:
                raise ValueError("Fabric IQ supports delegated/OBO authentication only")
            if not self.preview.data_agent_service_principal:
                raise ValueError("service-principal data agent auth requires its explicit preview flag")
        if self.kind is AgentEndpointKind.DATA_AGENT and self.iq_item_type is not FabricIqItemType.DATA_AGENT:
            raise ValueError("iq_item_type applies only to Fabric IQ endpoints")

    @property
    def delegated_permissions(self) -> tuple[str, ...]:
        if self.auth_mode is AuthMode.SERVICE_PRINCIPAL:
            return ()
        if self.kind is AgentEndpointKind.DATA_AGENT or self.iq_item_type is FabricIqItemType.DATA_AGENT:
            return DATA_AGENT_DELEGATED_PERMISSIONS
        return FABRIC_IQ_DELEGATED_PERMISSIONS

    def token_request(self, *, user_assertion: str | None = None) -> TokenRequest:
        scope = FABRIC_DEFAULT_SCOPE if self.kind is AgentEndpointKind.DATA_AGENT else POWER_BI_DEFAULT_SCOPE
        return TokenRequest(
            (scope,),
            delegated=self.auth_mode is AuthMode.DELEGATED_USER,
            user_assertion=user_assertion,
        )


@dataclass(frozen=True, slots=True)
class AgentRequest:
    prompt: str
    conversation_id: str | None = None

    def __post_init__(self) -> None:
        if not self.prompt.strip():
            raise ValueError("prompt cannot be empty")


@dataclass(frozen=True, slots=True)
class AgentResponse:
    text: str
    conversation_id: str | None = None
    metadata: Mapping[str, str] = field(default_factory=dict)


@runtime_checkable
class FabricAgentProvider(Protocol):
    def invoke(self, config: AgentEndpointConfig, request: AgentRequest, tokens: TokenProvider) -> AgentResponse:
        """Invoke an endpoint using a token acquired for this call."""


@dataclass(slots=True)
class MockFabricAgentProvider:
    """Deterministic local adapter. It validates token acquisition but performs no I/O."""

    responses: Mapping[str, str] = field(default_factory=dict)

    def invoke(self, config: AgentEndpointConfig, request: AgentRequest, tokens: TokenProvider) -> AgentResponse:
        token = tokens.acquire_token(config.token_request())
        if not token:
            raise ValueError("token provider returned an empty token")
        text = self.responses.get(request.prompt, f"mock:{request.prompt}")
        return AgentResponse(text=text, conversation_id=request.conversation_id, metadata={"provider": "mock"})
