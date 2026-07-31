from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from .contract import parse_profile
from .models import ColumnProfile, DatasetProfile, Proposal

MAX_CATEGORY_POINTS = 50
MAX_LINE_POINTS = 1000
MAX_SCATTER_POINTS = 5000
MAX_HEATMAP_CELLS = 2500
MAX_TABLE_ROWS = 1000


def recommend(profile: Mapping[str, Any], top_k: int | None = None) -> dict[str, Any]:
    """Return deterministic, ranked visualization proposals."""
    if top_k is not None and (isinstance(top_k, bool) or top_k < 1):
        raise ValueError("top_k must be a positive integer")
    dataset = parse_profile(profile)
    proposals = _build_candidates(dataset)
    proposals.sort(key=lambda proposal: (-proposal.score, proposal.visualization, proposal.id))
    selected = proposals[:top_k] if top_k is not None else proposals
    for rank, proposal in enumerate(selected, 1):
        proposal.rank = rank
    return {
        "contract_version": "1.0",
        "dataset": {
            "name": dataset.name,
            "row_count": dataset.row_count,
            "column_count": len(dataset.columns),
        },
        "proposals": [proposal.as_dict() for proposal in selected],
    }


def _build_candidates(dataset: DatasetProfile) -> list[Proposal]:
    numeric = [c for c in dataset.columns if c.is_numeric and not c.is_identifier]
    temporal = [c for c in dataset.columns if c.is_temporal]
    categorical = [
        c
        for c in dataset.columns
        if c.is_categorical and not c.is_identifier and not c.is_temporal
    ]
    stages = [c for c in dataset.columns if c.is_stage]
    orders = [c for c in dataset.columns if c.is_order and c not in stages]
    measures = [c for c in numeric if not c.is_order] or numeric
    proposals: list[Proposal] = []

    if measures:
        proposals.append(_kpi(dataset, measures[0]))
    if temporal and measures:
        proposals.append(_line(dataset, temporal[0], measures[0]))
    if categorical and measures:
        proposals.append(_bar(dataset, _best_category(categorical), measures[0]))
    if measures:
        proposals.append(_histogram(dataset, measures[0]))
    if stages and orders:
        proposals.append(_funnel(dataset, stages[0], orders[0], measures[0] if measures else None))
    if len(categorical) >= 2 and measures:
        proposals.append(
            _heatmap(
                dataset,
                _best_category(categorical),
                _best_category(categorical[1:]),
                measures[0],
            )
        )
    if len(measures) >= 2:
        proposals.append(_scatter(dataset, measures[0], measures[1], categorical[0] if categorical else None))
    proposals.append(_table(dataset))
    return proposals


def _base(
    dataset: DatasetProfile,
    *,
    kind: str,
    title: str,
    score: float,
    confidence: float,
    fields: dict[str, Any],
    rationale: list[str],
    transformations: list[dict[str, Any]],
    warnings: list[str],
    options: dict[str, Any],
    table_columns: list[ColumnProfile],
    summary: str,
    max_points: int,
) -> Proposal:
    options = {
        "animation": dataset.row_count <= 2000,
        "aria": {"enabled": True, "description": summary},
        "dataset": {"source": []},
        **options,
    }
    proposal_id = f"{kind}-" + "-".join(str(value) for value in fields.values() if value)
    component_id = f"{proposal_id}-component"
    table_id = f"{proposal_id}-table"
    return Proposal(
        id=proposal_id,
        visualization=kind,
        title=title,
        score=score,
        confidence=confidence,
        fields=fields,
        rationale=rationale,
        required_transformations=transformations,
        warnings=warnings,
        echarts_options=options,
        table=_table_spec(table_columns, transformations),
        composer=_composer_spec(
            kind=kind,
            title=title,
            fields=fields,
            columns=table_columns,
            component_id=component_id,
            table_id=table_id,
        ),
        accessibility={
            "summary": summary,
            "equivalent_table_included": True,
            "interaction": "Keyboard-accessible controls should expose the same filters and selection state as the chart.",
            "color": "Do not rely on color alone; retain labels, symbols, or values.",
        },
        limits={
            "dataset_rows": dataset.row_count,
            "recommended_max_rendered_points": max_points,
            "strategy": "Aggregate, bin, sample, or paginate before rendering when the limit is exceeded.",
        },
    )


def _kpi(dataset: DatasetProfile, value: ColumnProfile) -> Proposal:
    warnings = _null_warning(value, dataset)
    return _base(
        dataset,
        kind="kpi",
        title=value.name,
        score=0.88 if value.role in {"measure", "metric"} else 0.73,
        confidence=_confidence(value, dataset),
        fields={"value": value.name},
        rationale=[f"{value.name} is numeric and can provide an at-a-glance aggregate."],
        transformations=[{"operation": "aggregate", "field": value.name, "function": "sum"}],
        warnings=warnings,
        options={
            "title": {"text": value.name, "subtext": "Aggregate value"},
            "series": [
                {
                    "type": "gauge",
                    "min": 0,
                    "max": _safe_positive_max(value),
                    "detail": {"valueAnimation": False},
                    "data": [{"value": 0, "name": value.name}],
                }
            ],
        },
        table_columns=[value],
        summary=f"KPI showing the aggregate of {value.name}.",
        max_points=1,
    )


def _line(dataset: DatasetProfile, time: ColumnProfile, value: ColumnProfile) -> Proposal:
    warnings = _null_warning(time, dataset) + _null_warning(value, dataset)
    if dataset.row_count > MAX_LINE_POINTS:
        warnings.append("The time series should be aggregated to at most 1,000 displayed points.")
    transformations = [
        {"operation": "filter_nulls", "fields": [time.name, value.name]},
        {"operation": "aggregate", "group_by": [time.name], "field": value.name, "function": "sum"},
        {"operation": "sort", "field": time.name, "direction": "ascending"},
    ]
    return _base(
        dataset,
        kind="line",
        title=f"{value.name} over {time.name}",
        score=0.96,
        confidence=min(_confidence(time, dataset), _confidence(value, dataset)),
        fields={"x": time.name, "y": value.name},
        rationale=[
            f"{time.name} is temporal and {value.name} is numeric.",
            "Chronological ordering supports trend and change detection.",
        ],
        transformations=transformations,
        warnings=warnings,
        options={
            "tooltip": {"trigger": "axis"},
            "xAxis": {"type": "time", "name": time.name},
            "yAxis": {"type": "value", "name": value.name},
            "series": [
                {
                    "type": "line",
                    "name": value.name,
                    "encode": {"x": time.name, "y": value.name},
                    "showSymbol": dataset.row_count <= 100,
                    "sampling": "lttb",
                }
            ],
        },
        table_columns=[time, value],
        summary=f"Line chart of {value.name} over time using {time.name}.",
        max_points=MAX_LINE_POINTS,
    )


def _bar(dataset: DatasetProfile, category: ColumnProfile, value: ColumnProfile) -> Proposal:
    cardinality = category.distinct_count
    warnings = _null_warning(category, dataset) + _null_warning(value, dataset)
    if cardinality is None:
        warnings.append("Category cardinality is unknown; validate that labels remain readable.")
    elif cardinality > MAX_CATEGORY_POINTS:
        warnings.append("High category cardinality requires top-N selection and an Other bucket.")
    transformations = [
        {"operation": "aggregate", "group_by": [category.name], "field": value.name, "function": "sum"},
        {"operation": "sort", "field": value.name, "direction": "descending"},
        {"operation": "limit_categories", "count": 25, "remainder": "Other"},
    ]
    score = 0.90 if cardinality is not None and 2 <= cardinality <= 25 else 0.76
    return _base(
        dataset,
        kind="bar",
        title=f"{value.name} by {category.name}",
        score=score,
        confidence=min(_confidence(category, dataset), _confidence(value, dataset)),
        fields={"category": category.name, "value": value.name},
        rationale=[
            f"{category.name} is categorical and {value.name} is numeric.",
            "Descending order makes comparisons and leaders easy to scan.",
        ],
        transformations=transformations,
        warnings=warnings,
        options={
            "tooltip": {"trigger": "axis", "axisPointer": {"type": "shadow"}},
            "xAxis": {"type": "value", "name": value.name},
            "yAxis": {"type": "category", "name": category.name, "inverse": True},
            "series": [{"type": "bar", "encode": {"x": value.name, "y": category.name}}],
        },
        table_columns=[category, value],
        summary=f"Sorted horizontal bar chart comparing {value.name} across {category.name}.",
        max_points=MAX_CATEGORY_POINTS,
    )


def _histogram(dataset: DatasetProfile, value: ColumnProfile) -> Proposal:
    warnings = _null_warning(value, dataset)
    transformations = [
        {"operation": "filter_nulls", "fields": [value.name]},
        {"operation": "bin", "field": value.name, "method": "freedman_diaconis", "max_bins": 50},
        {"operation": "count", "group_by": ["bin_start", "bin_end"]},
    ]
    return _base(
        dataset,
        kind="histogram",
        title=f"Distribution of {value.name}",
        score=0.72,
        confidence=_confidence(value, dataset),
        fields={"value": value.name},
        rationale=[f"{value.name} is numeric, so binning can reveal shape, spread, and outliers."],
        transformations=transformations,
        warnings=warnings,
        options={
            "tooltip": {"trigger": "axis"},
            "xAxis": {"type": "category", "name": f"{value.name} range"},
            "yAxis": {"type": "value", "name": "Count"},
            "series": [{"type": "bar", "encode": {"x": "bin_label", "y": "count"}, "barGap": "0%"}],
        },
        table_columns=[value],
        summary=f"Histogram showing the distribution of {value.name} in up to 50 bins.",
        max_points=50,
    )


def _funnel(
    dataset: DatasetProfile,
    stage: ColumnProfile,
    order: ColumnProfile,
    value: ColumnProfile | None,
) -> Proposal:
    aggregate = value.name if value else "*"
    function = "sum" if value else "count"
    warnings = _null_warning(stage, dataset) + _null_warning(order, dataset)
    warnings.append("Confirm stages represent a single directional process before interpreting conversion.")
    fields = {"stage": stage.name, "order": order.name, "value": value.name if value else None}
    transformations = [
        {"operation": "aggregate", "group_by": [stage.name, order.name], "field": aggregate, "function": function},
        {"operation": "sort", "field": order.name, "direction": "ascending"},
    ]
    return _base(
        dataset,
        kind="funnel",
        title=f"Funnel by {stage.name}",
        score=0.94,
        confidence=min(_confidence(stage, dataset), _confidence(order, dataset)),
        fields=fields,
        rationale=[
            f"{stage.name} identifies stages and {order.name} provides explicit process order.",
            "A funnel is only proposed when both stage and order semantics are present.",
        ],
        transformations=transformations,
        warnings=warnings,
        options={
            "tooltip": {"trigger": "item"},
            "series": [
                {
                    "type": "funnel",
                    "sort": "none",
                    "name": stage.name,
                    "encode": {"itemName": stage.name, "value": value.name if value else "count"},
                    "label": {"show": True, "position": "inside"},
                }
            ],
        },
        table_columns=[stage, order] + ([value] if value else []),
        summary=f"Ordered funnel showing values for each {stage.name} stage.",
        max_points=30,
    )


def _heatmap(
    dataset: DatasetProfile,
    row: ColumnProfile,
    column: ColumnProfile,
    value: ColumnProfile,
) -> Proposal:
    row_count = row.distinct_count or 25
    column_count = column.distinct_count or 25
    warnings = _null_warning(row, dataset) + _null_warning(column, dataset)
    if row_count * column_count > MAX_HEATMAP_CELLS:
        warnings.append("The category cross-product is large; filter or aggregate to 2,500 cells.")
    transformations = [
        {"operation": "aggregate", "group_by": [row.name, column.name], "field": value.name, "function": "sum"},
        {"operation": "limit_cells", "count": MAX_HEATMAP_CELLS},
    ]
    return _base(
        dataset,
        kind="heatmap",
        title=f"{value.name} by {row.name} and {column.name}",
        score=0.78 if row_count * column_count <= MAX_HEATMAP_CELLS else 0.62,
        confidence=min(_confidence(row, dataset), _confidence(column, dataset), _confidence(value, dataset)),
        fields={"row": row.name, "column": column.name, "value": value.name},
        rationale=[
            f"{row.name} and {column.name} form two categorical axes.",
            f"Color can summarize the aggregated {value.name} at each intersection.",
        ],
        transformations=transformations,
        warnings=warnings,
        options={
            "tooltip": {"trigger": "item"},
            "xAxis": {"type": "category", "name": column.name},
            "yAxis": {"type": "category", "name": row.name},
            "visualMap": {"min": 0, "max": _safe_positive_max(value), "calculable": True, "orient": "horizontal"},
            "series": [{"type": "heatmap", "encode": {"x": column.name, "y": row.name, "value": value.name}}],
        },
        table_columns=[row, column, value],
        summary=f"Heatmap of aggregated {value.name} across {row.name} and {column.name}.",
        max_points=MAX_HEATMAP_CELLS,
    )


def _scatter(
    dataset: DatasetProfile,
    x: ColumnProfile,
    y: ColumnProfile,
    color: ColumnProfile | None,
) -> Proposal:
    warnings = _null_warning(x, dataset) + _null_warning(y, dataset)
    if dataset.row_count > MAX_SCATTER_POINTS:
        warnings.append("Use deterministic sampling or aggregation above 5,000 points.")
    transformations = [{"operation": "filter_nulls", "fields": [x.name, y.name]}]
    if dataset.row_count > MAX_SCATTER_POINTS:
        transformations.append(
            {"operation": "sample", "method": "deterministic_hash", "max_rows": MAX_SCATTER_POINTS}
        )
    encode: dict[str, Any] = {"x": x.name, "y": y.name}
    if color:
        encode["itemName"] = color.name
    return _base(
        dataset,
        kind="scatter",
        title=f"{y.name} versus {x.name}",
        score=0.82,
        confidence=min(_confidence(x, dataset), _confidence(y, dataset)),
        fields={"x": x.name, "y": y.name, "color": color.name if color else None},
        rationale=[
            f"{x.name} and {y.name} are numeric.",
            "A scatterplot can reveal association, clusters, and outliers.",
        ],
        transformations=transformations,
        warnings=warnings,
        options={
            "tooltip": {"trigger": "item"},
            "xAxis": {"type": "value", "name": x.name, "scale": True},
            "yAxis": {"type": "value", "name": y.name, "scale": True},
            "series": [{"type": "scatter", "encode": encode, "symbolSize": 8, "large": dataset.row_count > 2000}],
        },
        table_columns=[x, y] + ([color] if color else []),
        summary=f"Scatterplot comparing {y.name} with {x.name}.",
        max_points=MAX_SCATTER_POINTS,
    )


def _table(dataset: DatasetProfile) -> Proposal:
    warnings = []
    if dataset.row_count > MAX_TABLE_ROWS:
        warnings.append("Paginate or virtualize the table; do not render all rows at once.")
    columns = list(dataset.columns)
    return _base(
        dataset,
        kind="table",
        title=f"{dataset.name} data table",
        score=0.55,
        confidence=0.99,
        fields={"columns": [column.name for column in columns]},
        rationale=[
            "A table preserves exact values and is the accessible fallback for every visual.",
            "It is useful when detailed lookup is more important than pattern recognition.",
        ],
        transformations=[{"operation": "paginate", "page_size": 50}],
        warnings=warnings,
        options={
            "title": {"text": f"{dataset.name} data is available in the equivalent table"},
            "series": [],
        },
        table_columns=columns,
        summary=f"Paginated data table for {dataset.name}.",
        max_points=MAX_TABLE_ROWS,
    )


def _table_spec(
    columns: list[ColumnProfile], transformations: list[dict[str, Any]]
) -> dict[str, Any]:
    return {
        "caption": "Equivalent data for this visualization",
        "columns": [
            {
                "field": column.name,
                "label": column.name.replace("_", " ").strip().title(),
                "data_type": column.data_type,
            }
            for column in columns
        ],
        "row_header": columns[0].name if columns else None,
        "pagination": {"enabled": True, "page_size": 50, "maximum_rows": MAX_TABLE_ROWS},
        "transformations": transformations,
    }


def _composer_spec(
    *,
    kind: str,
    title: str,
    fields: dict[str, Any],
    columns: list[ColumnProfile],
    component_id: str,
    table_id: str,
) -> dict[str, Any]:
    is_table = kind == "table"
    is_kpi = kind == "kpi"
    filter_fields = [
        column.name
        for column in columns
        if column.is_categorical or column.is_temporal
    ]
    interactions = [
        {
            "type": "filter",
            "event": "selection",
            "target": "paired_components",
            "enabled": not is_kpi and not is_table,
        },
        {
            "type": "inspect",
            "event": "focus_or_hover",
            "target": "datum",
            "enabled": not is_table,
        },
    ]
    if is_table:
        interactions = [
            {
                "type": "sort",
                "event": "column_header_activation",
                "target": "rows",
                "enabled": True,
            },
            {
                "type": "paginate",
                "event": "pagination_control",
                "target": "rows",
                "enabled": True,
            },
        ]

    return {
        "component": {
            "id": component_id,
            "role": _component_role(kind),
            "visualization": kind,
        },
        "title": {
            "text": title,
            "level": 2,
            "show": True,
        },
        "data_binding": {
            "source": "transformed_dataset",
            "fields": fields,
            "required_fields": sorted(
                {
                    item
                    for value in fields.values()
                    for item in (value if isinstance(value, list) else [value])
                    if isinstance(item, str)
                }
            ),
        },
        "filters": {
            "scope": "proposal",
            "available_fields": filter_fields,
            "apply_mode": "client_or_server",
            "combine": "and",
        },
        "interactions": interactions,
        "layout": _layout_hint(kind),
        "formatting": {
            "kpi": _kpi_format(fields.get("value")) if is_kpi else None,
            "missing_value": "Not available",
        },
        "pairing": {
            "chart_component_id": None if is_table else component_id,
            "table_component_id": component_id if is_table else table_id,
            "relationship": "self" if is_table else "equivalent_data",
            "shared_filters": True,
            "shared_selection": not is_kpi,
        },
    }


def _component_role(kind: str) -> str:
    return {
        "kpi": "summary-metric",
        "table": "data-table",
        "line": "trend-chart",
        "bar": "comparison-chart",
        "histogram": "distribution-chart",
        "funnel": "process-chart",
        "heatmap": "matrix-chart",
        "scatter": "relationship-chart",
    }[kind]


def _layout_hint(kind: str) -> dict[str, Any]:
    if kind == "kpi":
        return {
            "preferred_columns": 3,
            "minimum_columns": 1,
            "minimum_height_px": 160,
            "aspect": "compact",
        }
    if kind == "table":
        return {
            "preferred_columns": 12,
            "minimum_columns": 6,
            "minimum_height_px": 320,
            "aspect": "wide",
        }
    return {
        "preferred_columns": 6,
        "minimum_columns": 4,
        "minimum_height_px": 320,
        "aspect": "landscape",
    }


def _kpi_format(field: Any) -> dict[str, Any]:
    name = field.lower() if isinstance(field, str) else ""
    currency_like = any(
        token in name for token in ("revenue", "sales", "amount", "cost", "price")
    )
    return {
        "style": "currency" if currency_like else "decimal",
        "currency": None,
        "currency_source": "dataset_metadata" if currency_like else None,
        "notation": "compact",
        "minimum_fraction_digits": 0,
        "maximum_fraction_digits": 1,
        "show_trend": False,
    }


def _best_category(columns: list[ColumnProfile]) -> ColumnProfile:
    return sorted(
        columns,
        key=lambda column: (
            column.distinct_count is None,
            abs((column.distinct_count or 25) - 10),
            column.name,
        ),
    )[0]


def _confidence(column: ColumnProfile, dataset: DatasetProfile) -> float:
    completeness = 1.0
    if dataset.row_count > 0:
        completeness = max(0.0, 1.0 - column.null_count / dataset.row_count)
    metadata = 0.05 if column.semantic_type else 0.0
    cardinality = 0.03 if column.distinct_count is not None else 0.0
    return min(0.99, 0.72 + 0.22 * completeness + metadata + cardinality)


def _null_warning(column: ColumnProfile, dataset: DatasetProfile) -> list[str]:
    if column.null_count <= 0:
        return []
    ratio = column.null_count / dataset.row_count if dataset.row_count else 0
    return [f"{column.name} contains {column.null_count} nulls ({ratio:.1%}); define null handling."]


def _safe_positive_max(column: ColumnProfile) -> float:
    maximum = column.maximum
    if isinstance(maximum, (int, float)) and not isinstance(maximum, bool) and maximum > 0:
        return float(maximum)
    return 100.0
