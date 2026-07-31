from __future__ import annotations

from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SessionCreate(StrictModel):
    session_id: str | None = Field(default=None, min_length=8, max_length=64)


class SessionCreated(StrictModel):
    workspace_id: str
    session_id: str
    access_token: str
    expires_at: str


class FilterOperator(StrEnum):
    EQ = "eq"
    NE = "ne"
    GT = "gt"
    GTE = "gte"
    LT = "lt"
    LTE = "lte"
    IN = "in"


class QueryFilter(StrictModel):
    field: str = Field(min_length=1, max_length=256)
    operator: FilterOperator
    value: str | int | float | bool | list[str | int | float | bool]

    @model_validator(mode="after")
    def validate_in_value(self) -> QueryFilter:
        if self.operator is FilterOperator.IN:
            if not isinstance(self.value, list) or not 1 <= len(self.value) <= 50:
                raise ValueError("in filters require a list of 1-50 scalar values")
        elif isinstance(self.value, list):
            raise ValueError("only the in operator accepts a list")
        return self


class AggregateOperation(StrEnum):
    COUNT = "count"
    SUM = "sum"
    AVG = "avg"
    MIN = "min"
    MAX = "max"


class AggregateMeasure(StrictModel):
    operation: AggregateOperation
    field: str | None = Field(default=None, min_length=1, max_length=256)
    alias: str | None = Field(default=None, min_length=1, max_length=64)

    @model_validator(mode="after")
    def validate_field(self) -> AggregateMeasure:
        if self.operation is not AggregateOperation.COUNT and self.field is None:
            raise ValueError(f"{self.operation} requires a field")
        return self


class AggregateQuery(StrictModel):
    dataset_id: str = Field(min_length=8, max_length=64)
    dimensions: list[str] = Field(default_factory=list, max_length=2)
    measures: list[AggregateMeasure] = Field(min_length=1, max_length=4)
    filters: list[QueryFilter] = Field(default_factory=list, max_length=8)
    limit: int = Field(default=100, ge=1, le=200)

    @field_validator("dimensions")
    @classmethod
    def unique_dimensions(cls, value: list[str]) -> list[str]:
        if len(set(value)) != len(value):
            raise ValueError("dimensions must be unique")
        return value


class ProposalDecisionKind(StrEnum):
    ACCEPT = "accepted"
    EDIT = "edited"
    REJECT = "rejected"


class ProposalDecision(StrictModel):
    decision: ProposalDecisionKind
    edits: dict[str, Any] | None = None

    @model_validator(mode="after")
    def validate_edits(self) -> ProposalDecision:
        if self.decision is ProposalDecisionKind.EDIT:
            if not self.edits:
                raise ValueError("edited proposals require edits")
            allowed = {"title", "fields", "echarts_options", "composer"}
            if not set(self.edits) <= allowed:
                raise ValueError("edits contain unsupported keys")
        elif self.edits is not None:
            raise ValueError("edits are only valid for the edited decision")
        return self


class DashboardContext(StrictModel):
    title: str = Field(min_length=1, max_length=100)
    style: Literal["corporate", "editorial", "minimal", "bold"] = "corporate"
    theme: DashboardTheme | None = None
    scope: Literal["dashboard", "chart"]
    selected_proposal_id: str | None = Field(default=None, max_length=256)
    active_proposal_ids: list[str] = Field(default_factory=list, max_length=12)


class DashboardTheme(StrictModel):
    name: str = Field(min_length=1, max_length=100)
    primary: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    accent: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    background: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    surface: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    text: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    muted: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    border: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    fontFamily: Literal["sans", "serif", "humanistSans"] = "sans"
    headingWeight: Literal[400, 500, 600, 700] = 600
    cornerStyle: Literal["square", "rounded", "pill"] = "rounded"
    navigationStyle: Literal["surface", "brand"] = "surface"
    heroStyle: Literal["surface", "brand"] = "surface"
    density: Literal["compact", "comfortable", "spacious"] = "comfortable"


class SiteCode(StrictModel):
    html: str = Field(min_length=1, max_length=50_000)
    css: str = Field(default="", max_length=50_000)

    @model_validator(mode="after")
    def reject_unsafe_code(self) -> SiteCode:
        combined = f"{self.html}\n{self.css}".lower()
        forbidden = (
            "<script",
            "<iframe",
            "<object",
            "<embed",
            "javascript:",
            "@import",
            "expression(",
            "url(",
        )
        if any(value in combined for value in forbidden):
            raise ValueError("site code contains unsupported executable or external content")
        return self


class DashboardOperation(StrictModel):
    action: Literal[
        "set_report_title",
        "set_chart_title",
        "set_chart_color",
        "set_chart_type",
        "remove_chart",
        "add_proposal",
        "set_site_style",
        "set_site_theme",
        "set_site_code",
    ]
    proposal_id: str | None = Field(default=None, max_length=256)
    value: str = Field(min_length=1, max_length=100)
    theme: DashboardTheme | None = None
    site_code: SiteCode | None = None

    @model_validator(mode="after")
    def validate_theme(self) -> DashboardOperation:
        if self.action == "set_site_theme" and self.theme is None:
            raise ValueError("set_site_theme requires theme tokens")
        if self.action != "set_site_theme" and self.theme is not None:
            raise ValueError("theme tokens are only valid for set_site_theme")
        if self.action == "set_site_code" and self.site_code is None:
            raise ValueError("set_site_code requires HTML and CSS")
        if self.action != "set_site_code" and self.site_code is not None:
            raise ValueError("site code is only valid for set_site_code")
        return self


class ToolEditDashboardParams(StrictModel):
    summary: str = Field(min_length=1, max_length=500)
    operations: list[DashboardOperation] = Field(min_length=1, max_length=8)


class ChatRequest(StrictModel):
    message: str = Field(min_length=1)
    dataset_id: str | None = Field(default=None, min_length=8, max_length=64)
    dashboard: DashboardContext | None = None


class ToolProfileParams(StrictModel):
    dataset_id: str


class ToolRecommendParams(StrictModel):
    dataset_id: str
    top_k: int = Field(default=5, ge=1, le=10)


class ToolAggregateParams(AggregateQuery):
    pass


SseEvent = Literal["start", "delta", "proposal", "done", "error"]
