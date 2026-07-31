from __future__ import annotations

import os
from dataclasses import dataclass


def _positive_int(name: str, default: int) -> int:
    value = int(os.getenv(name, default))
    if value <= 0:
        raise ValueError(f"{name} must be positive")
    return value


@dataclass(frozen=True, slots=True)
class Settings:
    provider: str = "local"
    max_file_bytes: int = 10 * 1024 * 1024
    max_rows: int = 100_000
    max_columns: int = 256
    max_datasets_per_session: int = 4
    max_sessions: int = 100
    session_ttl_seconds: int = 3600
    max_query_scan_rows: int = 100_000
    max_query_result_rows: int = 200
    max_query_result_bytes: int = 256 * 1024
    query_timeout_seconds: int = 2
    max_chat_chars: int = 4000
    max_sample_rows: int = 20
    max_proposals: int = 10
    copilot_model: str = "gpt-5.6-sol"
    cors_origins: tuple[str, ...] = (
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:5174",
        "http://localhost:5174",
    )

    @classmethod
    def from_env(cls) -> Settings:
        provider = os.getenv("DATA_AGENT_PROVIDER", "copilot").strip().lower()
        if provider not in {"local", "copilot"}:
            raise ValueError("DATA_AGENT_PROVIDER must be local or copilot")
        return cls(
            provider=provider,
            max_file_bytes=_positive_int("DATA_AGENT_MAX_FILE_BYTES", 10 * 1024 * 1024),
            max_rows=_positive_int("DATA_AGENT_MAX_ROWS", 100_000),
            max_columns=_positive_int("DATA_AGENT_MAX_COLUMNS", 256),
            max_datasets_per_session=_positive_int(
                "DATA_AGENT_MAX_DATASETS_PER_SESSION", 4
            ),
            max_sessions=_positive_int("DATA_AGENT_MAX_SESSIONS", 100),
            session_ttl_seconds=_positive_int("DATA_AGENT_SESSION_TTL_SECONDS", 3600),
            max_query_scan_rows=_positive_int(
                "DATA_AGENT_MAX_QUERY_SCAN_ROWS", 100_000
            ),
            max_query_result_rows=_positive_int(
                "DATA_AGENT_MAX_QUERY_RESULT_ROWS", 200
            ),
            max_query_result_bytes=_positive_int(
                "DATA_AGENT_MAX_QUERY_RESULT_BYTES", 256 * 1024
            ),
            query_timeout_seconds=_positive_int(
                "DATA_AGENT_QUERY_TIMEOUT_SECONDS", 2
            ),
            max_chat_chars=_positive_int("DATA_AGENT_MAX_CHAT_CHARS", 4000),
            copilot_model=os.getenv(
                "DATA_AGENT_COPILOT_MODEL",
                "gpt-5.6-sol",
            ).strip(),
            cors_origins=tuple(
                origin.strip()
                for origin in os.getenv(
                    "DATA_AGENT_CORS_ORIGINS",
                    "http://127.0.0.1:5173,http://localhost:5173,"
                    "http://127.0.0.1:5174,http://localhost:5174",
                ).split(",")
                if origin.strip()
            ),
        )
