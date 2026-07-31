from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from pathlib import Path as FilePath
from typing import Annotated, Any

from data_profiler import (
    DataProfilerError,
    InvalidInputError,
    LimitExceededError,
    ProfileLimits,
    ingest,
    profile,
)
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Path, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from visualization_recommender import recommend

from .config import Settings
from .models import (
    AggregateQuery,
    ChatRequest,
    ProposalDecision,
    SessionCreate,
    SessionCreated,
)
from .providers import AgentProvider, CopilotProvider, LocalProvider
from .query import execute_aggregate
from .security import guard_chat_prompt, validate_json_edits
from .workspace import SessionState, WorkspaceStore

_MIME_TYPES = {
    ".csv": {"text/csv", "application/csv", "text/plain", "application/octet-stream"},
    ".json": {"application/json", "text/json", "text/plain", "application/octet-stream"},
    ".jsonl": {
        "application/x-ndjson",
        "application/jsonl",
        "text/plain",
        "application/octet-stream",
    },
    ".ndjson": {
        "application/x-ndjson",
        "application/jsonl",
        "text/plain",
        "application/octet-stream",
    },
    ".xlsx": {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/octet-stream",
    },
}


def create_app(
    settings: Settings | None = None, provider: AgentProvider | None = None
) -> FastAPI:
    settings = settings or Settings.from_env()
    store = WorkspaceStore(settings)
    selected_provider = provider or (
        CopilotProvider(store, settings)
        if settings.provider == "copilot"
        else LocalProvider(store)
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        yield
        await selected_provider.close()

    app = FastAPI(
        title="Vibecode Data Agent API",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.store = store
    app.state.provider = selected_provider
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(settings.cors_origins),
            allow_credentials=False,
            allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
            allow_headers=["Content-Type", "X-Session-Token"],
        )

    def authorized(
        workspace_id: str = Path(),
        session_id: str = Path(),
        token: str | None = Header(default=None, alias="X-Session-Token"),
    ) -> SessionState:
        return store.authorize(workspace_id, session_id, token)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "provider": settings.provider}

    @app.post(
        "/v1/workspaces/{workspace_id}/sessions",
        response_model=SessionCreated,
        status_code=201,
    )
    def create_session(workspace_id: str, body: SessionCreate) -> SessionCreated:
        state = store.create(workspace_id, body.session_id)
        return SessionCreated(
            workspace_id=state.workspace_id,
            session_id=state.id,
            access_token=state.token,
            expires_at=state.expires_at.isoformat(),
        )

    @app.post(
        "/v1/workspaces/{workspace_id}/sessions/{session_id}/datasets",
        status_code=201,
    )
    async def upload_dataset(
        file: Annotated[UploadFile, File()],
        worksheet: Annotated[str | None, Form()] = None,
        state: SessionState = Depends(authorized),
    ) -> dict[str, Any]:
        filename = FilePath(file.filename or "").name
        if not filename or len(filename) > 255 or "\x00" in filename:
            raise HTTPException(status_code=422, detail="invalid filename")
        suffix = next((item for item in _MIME_TYPES if filename.lower().endswith(item)), None)
        if suffix is None:
            raise HTTPException(
                status_code=415,
                detail="only CSV, JSON, JSONL, and XLSX are allowed",
            )
        content_type = (file.content_type or "").split(";", 1)[0].lower()
        if content_type not in _MIME_TYPES[suffix]:
            raise HTTPException(status_code=415, detail="file content type does not match extension")
        data = await file.read(settings.max_file_bytes + 1)
        await file.close()
        if len(data) > settings.max_file_bytes:
            raise HTTPException(status_code=413, detail="upload exceeds configured byte limit")
        limits = ProfileLimits(
            max_file_bytes=settings.max_file_bytes,
            max_rows=settings.max_rows,
            max_columns=settings.max_columns,
            max_sample_rows=settings.max_sample_rows,
            detection_bytes=min(64 * 1024, settings.max_file_bytes),
        )
        try:
            dataset = ingest(
                data,
                filename=filename,
                worksheet=worksheet,
                limits=limits,
            )
            data_profile = profile(dataset, limits=limits)
        except LimitExceededError as exc:
            raise HTTPException(status_code=413, detail=str(exc)) from exc
        except (InvalidInputError, DataProfilerError, ValueError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        stored = store.add_dataset(state, filename, dataset, data_profile)
        proposal_contract = recommend(data_profile.to_dict(), top_k=settings.max_proposals)
        stored.proposals = {
            item["id"]: {**item, "state": "pending", "edits": None}
            for item in proposal_contract["proposals"]
        }
        return {
            "dataset_id": stored.id,
            "filename": filename,
            "shape": data_profile.shape,
            "proposal_count": len(stored.proposals),
        }

    @app.get(
        "/v1/workspaces/{workspace_id}/sessions/{session_id}/datasets/{dataset_id}/profile"
    )
    def get_profile(
        dataset_id: str, state: SessionState = Depends(authorized)
    ) -> dict[str, Any]:
        return store.dataset(state, dataset_id).profile.to_dict()

    @app.get(
        "/v1/workspaces/{workspace_id}/sessions/{session_id}/datasets/{dataset_id}/sample"
    )
    def get_sample(
        dataset_id: str, state: SessionState = Depends(authorized)
    ) -> dict[str, Any]:
        stored = store.dataset(state, dataset_id)
        return {"dataset_id": dataset_id, "rows": stored.profile.sample_rows}

    @app.get(
        "/v1/workspaces/{workspace_id}/sessions/{session_id}/datasets/{dataset_id}/proposals"
    )
    def get_proposals(
        dataset_id: str, state: SessionState = Depends(authorized)
    ) -> dict[str, Any]:
        stored = store.dataset(state, dataset_id)
        return {"dataset_id": dataset_id, "proposals": list(stored.proposals.values())}

    @app.patch(
        "/v1/workspaces/{workspace_id}/sessions/{session_id}/datasets/"
        "{dataset_id}/proposals/{proposal_id}"
    )
    def decide_proposal(
        dataset_id: str,
        proposal_id: str,
        body: ProposalDecision,
        state: SessionState = Depends(authorized),
    ) -> dict[str, Any]:
        stored = store.dataset(state, dataset_id)
        proposal = stored.proposals.get(proposal_id)
        if proposal is None:
            raise HTTPException(status_code=404, detail="proposal not found")
        if body.edits is not None:
            validate_json_edits(body.edits)
            encoded = json.dumps(body.edits)
            if len(encoded.encode()) > 32 * 1024:
                raise HTTPException(status_code=413, detail="proposal edits are too large")
        proposal["state"] = body.decision.value
        proposal["edits"] = body.edits
        return proposal

    @app.post(
        "/v1/workspaces/{workspace_id}/sessions/{session_id}/query"
    )
    def aggregate_query(
        body: AggregateQuery,
        state: SessionState = Depends(authorized),
    ) -> dict[str, Any]:
        stored = store.dataset(state, body.dataset_id)
        return execute_aggregate(stored, body, settings)

    @app.post(
        "/v1/workspaces/{workspace_id}/sessions/{session_id}/chat"
    )
    async def chat(
        body: ChatRequest,
        state: SessionState = Depends(authorized),
    ) -> StreamingResponse:
        message = guard_chat_prompt(body.message, settings.max_chat_chars)
        if body.dataset_id:
            store.dataset(state, body.dataset_id)

        async def events():
            yield _sse("start", {"session_id": state.id, "provider": settings.provider})
            try:
                async for item in selected_provider.stream(
                    state,
                    message,
                    body.dataset_id,
                    body.dashboard.model_dump() if body.dashboard else None,
                ):
                    yield _sse(item["event"], item["data"])
                yield _sse("done", {"session_id": state.id})
            except Exception:
                yield _sse("error", {"message": "agent request failed"})

        return StreamingResponse(
            events(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache, no-store",
                "X-Accel-Buffering": "no",
            },
        )

    portal_dist = os.getenv("PORTAL_DIST_DIR")
    if portal_dist:
        portal_path = FilePath(portal_dist).resolve()
        if not portal_path.is_dir():
            raise ValueError("PORTAL_DIST_DIR must reference an existing directory")
        app.mount("/", StaticFiles(directory=portal_path, html=True), name="portal")

    return app


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


app = create_app()
