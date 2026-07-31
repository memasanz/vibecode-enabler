"""Shared validation helpers."""

from __future__ import annotations

import re
from urllib.parse import urlparse
from uuid import UUID

_WORKLOAD_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9][A-Za-z0-9-]{0,31}$")
_ENTRY_NAME = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")


def validate_uuid(value: str, field_name: str) -> str:
    try:
        parsed = UUID(value)
    except (ValueError, AttributeError) as exc:
        raise ValueError(f"{field_name} must be a UUID") from exc
    if str(parsed) != value.lower():
        raise ValueError(f"{field_name} must use canonical UUID form")
    return value


def validate_https_url(value: str, field_name: str, *, allow_localhost: bool = False) -> str:
    parsed = urlparse(value)
    local = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    valid_scheme = parsed.scheme == "https" or (allow_localhost and local and parsed.scheme == "http")
    if not valid_scheme or not parsed.hostname or parsed.username or parsed.password or parsed.fragment:
        raise ValueError(f"{field_name} must be an absolute HTTPS URL without credentials or fragment")
    return value


def validate_workload_name(value: str) -> str:
    if not _WORKLOAD_NAME.fullmatch(value):
        raise ValueError("workload_name must be Organization.WorkloadId; WorkloadId is at most 32 characters")
    return value


def validate_entry_name(value: str) -> str:
    if not _ENTRY_NAME.fullmatch(value):
        raise ValueError("entry point name must start with a letter and contain at most 64 safe characters")
    return value
