from __future__ import annotations

import hmac
import threading
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from data_profiler import DataProfile, Dataset
from fastapi import HTTPException

from .config import Settings
from .security import new_id, new_token, validate_id


@dataclass(slots=True)
class StoredDataset:
    id: str
    filename: str
    dataset: Dataset
    profile: DataProfile
    proposals: dict[str, dict[str, Any]] = field(default_factory=dict)


@dataclass(slots=True)
class SessionState:
    workspace_id: str
    id: str
    token: str
    expires_at: datetime
    datasets: dict[str, StoredDataset] = field(default_factory=dict)
    provider_session: Any = None
    dashboard_context: dict[str, Any] | None = None
    dashboard_patches: list[dict[str, Any]] = field(default_factory=list)


class WorkspaceStore:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._sessions: dict[tuple[str, str], SessionState] = {}
        self._lock = threading.RLock()

    def create(self, workspace_id: str, requested_id: str | None = None) -> SessionState:
        validate_id(workspace_id, "workspace_id")
        session_id = validate_id(requested_id, "session_id") if requested_id else new_id("ses")
        with self._lock:
            self._purge_expired()
            if len(self._sessions) >= self.settings.max_sessions:
                raise HTTPException(status_code=429, detail="session capacity reached")
            key = (workspace_id, session_id)
            if key in self._sessions:
                raise HTTPException(status_code=409, detail="session already exists")
            state = SessionState(
                workspace_id=workspace_id,
                id=session_id,
                token=new_token(),
                expires_at=datetime.now(UTC)
                + timedelta(seconds=self.settings.session_ttl_seconds),
            )
            self._sessions[key] = state
            return state

    def authorize(self, workspace_id: str, session_id: str, token: str | None) -> SessionState:
        validate_id(workspace_id, "workspace_id")
        validate_id(session_id, "session_id")
        with self._lock:
            self._purge_expired()
            state = self._sessions.get((workspace_id, session_id))
            if state is None or token is None or not hmac.compare_digest(state.token, token):
                raise HTTPException(status_code=401, detail="invalid or expired session")
            state.expires_at = datetime.now(UTC) + timedelta(
                seconds=self.settings.session_ttl_seconds
            )
            return state

    def dataset(self, state: SessionState, dataset_id: str) -> StoredDataset:
        validate_id(dataset_id, "dataset_id")
        result = state.datasets.get(dataset_id)
        if result is None:
            raise HTTPException(status_code=404, detail="dataset not found")
        return result

    def add_dataset(
        self, state: SessionState, filename: str, dataset: Dataset, profile: DataProfile
    ) -> StoredDataset:
        with self._lock:
            if len(state.datasets) >= self.settings.max_datasets_per_session:
                raise HTTPException(status_code=429, detail="dataset limit reached")
            stored = StoredDataset(new_id("dat"), filename, dataset, profile)
            state.datasets[stored.id] = stored
            return stored

    def _purge_expired(self) -> None:
        now = datetime.now(UTC)
        expired = [key for key, value in self._sessions.items() if value.expires_at <= now]
        for key in expired:
            del self._sessions[key]
