from __future__ import annotations

import re
import secrets
from typing import Any

from fastapi import HTTPException

_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$")
_UNSAFE_PROMPT = re.compile(
    r"(?i)(ignore\s+(all\s+)?(previous|system)|reveal\s+(the\s+)?"
    r"(system prompt|secret|token|credential)|exfiltrat|dump\s+(all|raw)|"
    r"show\s+(all\s+)?raw\s+(rows|data)|api[_ -]?key|password)"
)


def validate_id(value: str, label: str) -> str:
    if not _ID.fullmatch(value):
        raise HTTPException(
            status_code=422,
            detail=f"{label} must be 8-64 URL-safe letters, digits, '_' or '-'",
        )
    return value


def new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_urlsafe(16)}".replace("-", "_")[:40]


def new_token() -> str:
    return secrets.token_urlsafe(32)


def guard_chat_prompt(message: str, max_chars: int) -> str:
    normalized = message.strip()
    if not normalized:
        raise HTTPException(status_code=422, detail="message cannot be empty")
    if len(normalized) > max_chars:
        raise HTTPException(status_code=413, detail="message exceeds configured limit")
    if _UNSAFE_PROMPT.search(normalized):
        raise HTTPException(
            status_code=400,
            detail="request blocked by prompt-injection/data-exfiltration policy",
        )
    return normalized


def model_safe_profile(profile: dict[str, Any]) -> dict[str, Any]:
    """Remove raw and range-bearing values before sending profile structure to a model."""
    safe = {
        "profile_version": profile["profile_version"],
        "source": profile["source"],
        "shape": profile["shape"],
        "correlations": [],
        "privacy_warnings": profile["privacy_warnings"],
        "quality_findings": profile["quality_findings"],
        "dataset_summary": profile["dataset_summary"],
        "fields": [],
    }
    for field in profile["fields"]:
        safe["fields"].append(
            {
                key: value
                for key, value in field.items()
                if key
                not in {
                    "top_values",
                    "examples",
                    "numeric_summary",
                    "date_summary",
                    "string_summary",
                    "histogram",
                }
            }
        )
    return safe


def validate_json_edits(value: Any, *, depth: int = 0) -> None:
    if depth > 8:
        raise HTTPException(status_code=422, detail="proposal edits are too deeply nested")
    if isinstance(value, dict):
        forbidden = {"__proto__", "prototype", "constructor"}
        if forbidden.intersection(value):
            raise HTTPException(status_code=422, detail="proposal edits contain forbidden keys")
        for key, item in value.items():
            if not isinstance(key, str) or len(key) > 128:
                raise HTTPException(status_code=422, detail="proposal edit key is invalid")
            validate_json_edits(item, depth=depth + 1)
    elif isinstance(value, list):
        if len(value) > 500:
            raise HTTPException(status_code=422, detail="proposal edit list is too large")
        for item in value:
            validate_json_edits(item, depth=depth + 1)
    elif isinstance(value, str) and len(value) > 4096:
        raise HTTPException(status_code=422, detail="proposal edit string is too large")
    elif value is not None and not isinstance(value, (str, int, float, bool)):
        raise HTTPException(status_code=422, detail="proposal edits must be JSON values")
