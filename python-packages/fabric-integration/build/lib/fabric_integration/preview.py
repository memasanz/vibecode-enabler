"""Explicit switches for preview-only contracts."""

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class PreviewFlags:
    fabric_iq: bool = False
    data_agent_service_principal: bool = False
    fabric_embed: bool = False
    extensibility_toolkit: bool = False
