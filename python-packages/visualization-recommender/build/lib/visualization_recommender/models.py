from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


NUMERIC_TYPES = {"integer", "number", "float", "double", "decimal", "numeric"}
TEMPORAL_TYPES = {"date", "datetime", "timestamp", "time"}
CATEGORICAL_TYPES = {"string", "category", "categorical", "boolean"}


@dataclass(frozen=True)
class ColumnProfile:
    name: str
    data_type: str
    semantic_type: str | None = None
    distinct_count: int | None = None
    null_count: int = 0
    minimum: Any = None
    maximum: Any = None
    examples: tuple[Any, ...] = ()
    ordered_values: tuple[Any, ...] = ()

    @property
    def role(self) -> str:
        return (self.semantic_type or "").lower()

    @property
    def is_numeric(self) -> bool:
        return self.data_type.lower() in NUMERIC_TYPES or self.role in {
            "measure",
            "metric",
            "order",
            "sequence",
        }

    @property
    def is_temporal(self) -> bool:
        return self.data_type.lower() in TEMPORAL_TYPES or self.role in {
            "date",
            "datetime",
            "temporal",
            "time",
        }

    @property
    def is_categorical(self) -> bool:
        return (
            self.data_type.lower() in CATEGORICAL_TYPES
            or self.role in {"dimension", "category", "stage", "ordinal"}
        )

    @property
    def is_identifier(self) -> bool:
        return self.role in {"id", "identifier", "key"} or self.name.lower().endswith("_id")

    @property
    def is_stage(self) -> bool:
        lowered = self.name.lower()
        if self.role:
            return self.role in {"stage", "funnel_stage"}
        return any(token in lowered for token in ("stage", "funnel_step", "pipeline_step")) and not any(
            token in lowered for token in ("order", "sequence", "rank")
        )

    @property
    def is_order(self) -> bool:
        lowered = self.name.lower()
        return self.role in {"order", "sequence", "ordinal"} or any(
            token in lowered for token in ("stage_order", "sort_order", "sequence")
        )


@dataclass(frozen=True)
class DatasetProfile:
    name: str
    row_count: int
    columns: tuple[ColumnProfile, ...]


@dataclass
class Proposal:
    id: str
    visualization: str
    title: str
    score: float
    confidence: float
    fields: dict[str, Any]
    rationale: list[str]
    required_transformations: list[dict[str, Any]]
    warnings: list[str]
    echarts_options: dict[str, Any]
    table: dict[str, Any]
    composer: dict[str, Any]
    accessibility: dict[str, Any]
    limits: dict[str, Any]
    rank: int = field(default=0)

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "rank": self.rank,
            "visualization": self.visualization,
            "title": self.title,
            "score": round(self.score, 3),
            "confidence": round(self.confidence, 3),
            "fields": self.fields,
            "rationale": self.rationale,
            "required_transformations": self.required_transformations,
            "warnings": self.warnings,
            "echarts_options": self.echarts_options,
            "table": self.table,
            "composer": self.composer,
            "accessibility": self.accessibility,
            "limits": self.limits,
        }
