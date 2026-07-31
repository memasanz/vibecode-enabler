from __future__ import annotations

import json
import math
import time
from collections import defaultdict
from typing import Any

from fastapi import HTTPException

from .config import Settings
from .models import AggregateOperation, AggregateQuery, FilterOperator
from .workspace import StoredDataset


def _number(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def _matches(value: Any, operator: FilterOperator, expected: Any) -> bool:
    if operator is FilterOperator.IN:
        return value in expected or str(value) in {str(item) for item in expected}
    left_number, right_number = _number(value), _number(expected)
    left, right = (
        (left_number, right_number)
        if left_number is not None and right_number is not None
        else (str(value), str(expected))
    )
    return {
        FilterOperator.EQ: left == right,
        FilterOperator.NE: left != right,
        FilterOperator.GT: left > right,
        FilterOperator.GTE: left >= right,
        FilterOperator.LT: left < right,
        FilterOperator.LTE: left <= right,
    }[operator]


def execute_aggregate(
    stored: StoredDataset, query: AggregateQuery, settings: Settings
) -> dict[str, Any]:
    columns = set(stored.dataset.columns)
    referenced = set(query.dimensions)
    referenced.update(item.field for item in query.measures if item.field)
    referenced.update(item.field for item in query.filters)
    unknown = sorted(referenced - columns)
    if unknown:
        raise HTTPException(status_code=422, detail=f"unknown fields: {unknown}")
    pii_fields = {item["field"] for item in stored.profile.privacy_warnings}
    if pii_fields.intersection(referenced):
        raise HTTPException(status_code=403, detail="PII-like fields cannot be queried")
    aliases = [
        item.alias
        or ("count" if item.operation is AggregateOperation.COUNT else f"{item.operation.value}_{item.field}")
        for item in query.measures
    ]
    if len(set(aliases)) != len(aliases) or set(aliases).intersection(query.dimensions):
        raise HTTPException(status_code=422, detail="aggregate aliases must be unique")
    numeric_fields = {
        item["name"]
        for item in stored.profile.fields
        if item["inferred_type"] in {"integer", "number"}
    }
    invalid_numeric = [
        item.field
        for item in query.measures
        if item.operation
        in {
            AggregateOperation.SUM,
            AggregateOperation.AVG,
            AggregateOperation.MIN,
            AggregateOperation.MAX,
        }
        and item.field not in numeric_fields
    ]
    if invalid_numeric:
        raise HTTPException(
            status_code=422, detail=f"non-numeric aggregate fields: {invalid_numeric}"
        )

    deadline = time.perf_counter() + settings.query_timeout_seconds
    groups: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
    scanned = 0
    for row in stored.dataset.rows:
        scanned += 1
        if scanned > settings.max_query_scan_rows:
            raise HTTPException(status_code=413, detail="query scan row limit exceeded")
        if time.perf_counter() > deadline:
            raise HTTPException(status_code=408, detail="query time limit exceeded")
        if all(_matches(row.get(item.field), item.operator, item.value) for item in query.filters):
            groups[tuple(row.get(field) for field in query.dimensions)].append(row)

    results: list[dict[str, Any]] = []
    for key in sorted(groups, key=lambda item: tuple(str(value) for value in item)):
        rows = groups[key]
        result = dict(zip(query.dimensions, key, strict=True))
        for index, measure in enumerate(query.measures):
            alias = measure.alias or (
                "count"
                if measure.operation is AggregateOperation.COUNT
                else f"{measure.operation.value}_{measure.field}"
            )
            values = (
                [_number(row.get(measure.field)) for row in rows]
                if measure.field
                else []
            )
            numeric = [value for value in values if value is not None]
            if measure.operation is AggregateOperation.COUNT:
                result[alias] = (
                    len(rows) if measure.field is None else sum(row.get(measure.field) is not None for row in rows)
                )
            elif not numeric:
                result[alias] = None
            elif measure.operation is AggregateOperation.SUM:
                result[alias] = sum(numeric)
            elif measure.operation is AggregateOperation.AVG:
                result[alias] = sum(numeric) / len(numeric)
            elif measure.operation is AggregateOperation.MIN:
                result[alias] = min(numeric)
            else:
                result[alias] = max(numeric)
        results.append(result)
        if len(results) >= min(query.limit, settings.max_query_result_rows):
            break
    response = {
        "columns": query.dimensions + aliases,
        "rows": results,
        "scanned_rows": scanned,
    }
    if len(json.dumps(response, default=str).encode()) > settings.max_query_result_bytes:
        raise HTTPException(status_code=413, detail="query result byte limit exceeded")
    return response
