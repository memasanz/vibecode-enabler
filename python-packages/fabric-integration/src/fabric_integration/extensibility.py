"""Fabric Extensibility Toolkit workload metadata contracts."""

from __future__ import annotations

from dataclasses import dataclass, field

from .preview import PreviewFlags
from .validation import (
    validate_entry_name,
    validate_https_url,
    validate_uuid,
    validate_workload_name,
)


@dataclass(frozen=True, slots=True)
class EntryPoint:
    name: str
    route: str
    display_name: str

    def __post_init__(self) -> None:
        validate_entry_name(self.name)
        if not self.route.startswith("/") or "//" in self.route:
            raise ValueError("entry point route must be an absolute application path")
        if not self.display_name.strip():
            raise ValueError("entry point display_name cannot be empty")


@dataclass(frozen=True, slots=True)
class WorkloadManifest:
    workload_name: str
    version: str
    frontend_app_id: str
    frontend_url: str
    entry_points: tuple[EntryPoint, ...]
    required_permissions: tuple[str, ...] = ()
    preview: PreviewFlags = field(default_factory=PreviewFlags)

    def __post_init__(self) -> None:
        validate_workload_name(self.workload_name)
        validate_uuid(self.frontend_app_id, "frontend_app_id")
        validate_https_url(self.frontend_url, "frontend_url", allow_localhost=True)
        if len(self.version.split(".")) != 3 or any(not part.isdigit() for part in self.version.split(".")):
            raise ValueError("version must be numeric semantic version (major.minor.patch)")
        if not self.entry_points:
            raise ValueError("at least one entry point is required")
        if len({entry.name for entry in self.entry_points}) != len(self.entry_points):
            raise ValueError("entry point names must be unique")
        if not self.preview.extensibility_toolkit:
            raise ValueError("Extensibility Toolkit scaffold requires its explicit preview flag")
