from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from .models import ColumnProfile, DatasetProfile


def parse_profile(value: Mapping[str, Any]) -> DatasetProfile:
    """Parse a permissive generic profile contract into normalized models."""
    if not isinstance(value, Mapping):
        raise ValueError("dataset profile must be a JSON object")

    raw_columns = value.get("columns") or value.get("fields")
    if not isinstance(raw_columns, list) or not raw_columns:
        raise ValueError("dataset profile must contain a non-empty columns array")

    columns: list[ColumnProfile] = []
    seen: set[str] = set()
    for index, raw in enumerate(raw_columns):
        if not isinstance(raw, Mapping):
            raise ValueError(f"column at index {index} must be an object")
        name = raw.get("name") or raw.get("field")
        data_type = (
            raw.get("data_type")
            or raw.get("inferred_type")
            or raw.get("type")
            or raw.get("dtype")
        )
        if not isinstance(name, str) or not name.strip():
            raise ValueError(f"column at index {index} requires a name")
        if name in seen:
            raise ValueError(f"duplicate column name: {name}")
        if not isinstance(data_type, str) or not data_type.strip():
            raise ValueError(f"column {name} requires a data_type")
        seen.add(name)
        stats = raw.get("statistics") if isinstance(raw.get("statistics"), Mapping) else {}
        examples = raw.get("examples") or raw.get("sample_values") or ()
        ordered = raw.get("ordered_values") or raw.get("categories") or ()
        columns.append(
            ColumnProfile(
                name=name,
                data_type=data_type.lower(),
                semantic_type=_optional_string(
                    raw.get("semantic_type") or raw.get("role")
                ),
                distinct_count=_optional_nonnegative_int(
                    raw.get(
                        "distinct_count",
                        raw.get("unique_count", stats.get("distinct_count")),
                    ),
                    f"{name}.distinct_count",
                ),
                null_count=_optional_nonnegative_int(
                    raw.get(
                        "null_count",
                        raw.get("missing_count", stats.get("null_count", 0)),
                    ),
                    f"{name}.null_count",
                )
                or 0,
                minimum=raw.get("minimum", stats.get("min")),
                maximum=raw.get("maximum", stats.get("max")),
                examples=tuple(examples) if isinstance(examples, list) else (),
                ordered_values=tuple(ordered) if isinstance(ordered, list) else (),
            )
        )

    shape = value.get("shape") if isinstance(value.get("shape"), Mapping) else {}
    row_count = _optional_nonnegative_int(
        value.get("row_count", value.get("rows", shape.get("rows", 0))),
        "row_count",
    )
    return DatasetProfile(
        name=str(value.get("name") or value.get("dataset_name") or "Dataset"),
        row_count=row_count or 0,
        columns=tuple(columns),
    )


def _optional_string(value: Any) -> str | None:
    return value.lower() if isinstance(value, str) and value.strip() else None


def _optional_nonnegative_int(value: Any, label: str) -> int | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(f"{label} must be a non-negative integer")
    return value
