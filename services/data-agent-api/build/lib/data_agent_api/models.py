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


class ChatRequest(StrictModel):
    message: str = Field(min_length=1)
    dataset_id: str | None = Field(default=None, min_length=8, max_length=64)


class ToolProfileParams(StrictModel):
    dataset_id: str


class ToolRecommendParams(StrictModel):
    dataset_id: str
    top_k: int = Field(default=5, ge=1, le=10)


class ToolAggregateParams(AggregateQuery):
    pass


SseEvent = Literal["start", "delta", "proposal", "done", "error"]
