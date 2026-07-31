from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from visualization_recommender import recommend


FIXTURE = Path(__file__).parent / "fixtures" / "sales_profile.json"


def load_profile() -> dict[str, Any]:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def test_recommendations_cover_supported_visualizations() -> None:
    result = recommend(load_profile())
    kinds = {proposal["visualization"] for proposal in result["proposals"]}
    assert kinds == {"kpi", "line", "bar", "histogram", "funnel", "heatmap", "scatter", "table"}
    assert [proposal["rank"] for proposal in result["proposals"]] == list(range(1, 9))
    assert result["proposals"][0]["visualization"] == "line"


def test_output_is_deterministic_explainable_and_complete() -> None:
    first = recommend(load_profile())
    second = recommend(load_profile())
    assert first == second
    for proposal in first["proposals"]:
        assert 0 <= proposal["confidence"] <= 1
        assert proposal["rationale"]
        assert "required_transformations" in proposal
        assert "warnings" in proposal
        assert proposal["accessibility"]["equivalent_table_included"] is True
        assert proposal["table"]["columns"]
        assert proposal["limits"]["recommended_max_rendered_points"] > 0
        composer = proposal["composer"]
        assert composer["component"]["role"]
        assert composer["title"]["text"] == proposal["title"]
        assert composer["data_binding"]["source"] == "transformed_dataset"
        assert "filters" in composer
        assert composer["interactions"]
        assert composer["layout"]["preferred_columns"] > 0
        assert composer["pairing"]["table_component_id"]

    kpi = next(item for item in first["proposals"] if item["visualization"] == "kpi")
    assert kpi["composer"]["formatting"]["kpi"]["notation"] == "compact"


def test_echarts_options_are_json_safe_and_contain_no_executable_formatter() -> None:
    result = recommend(load_profile())
    encoded = json.dumps(result["proposals"])
    assert "formatter" not in encoded.lower()
    assert "=>" not in encoded
    assert "function (" not in encoded.lower()
    assert "jsx" not in encoded.lower()
    assert "<script" not in encoded.lower()
    for proposal in result["proposals"]:
        assert_no_callable(proposal["echarts_options"])


def test_funnel_requires_stage_and_order_fields() -> None:
    profile = load_profile()
    profile["columns"] = [
        column for column in profile["columns"] if column["name"] != "stage_order"
    ]
    assert "funnel" not in {
        proposal["visualization"] for proposal in recommend(profile)["proposals"]
    }


def test_top_k_and_generic_contract_aliases() -> None:
    profile = {
        "dataset_name": "Tiny",
        "rows": 3,
        "fields": [
            {"field": "day", "type": "datetime", "role": "date"},
            {"field": "count", "dtype": "integer", "role": "metric"},
        ],
    }
    result = recommend(profile, top_k=2)
    assert len(result["proposals"]) == 2
    assert result["dataset"]["name"] == "Tiny"


def test_accepts_data_profiler_contract() -> None:
    result = recommend(
        {
            "shape": {"rows": 2, "columns": 2},
            "fields": [
                {
                    "name": "month",
                    "inferred_type": "date",
                    "unique_count": 2,
                    "missing_count": 0,
                },
                {
                    "name": "revenue",
                    "inferred_type": "number",
                    "unique_count": 2,
                    "missing_count": 0,
                },
            ],
        }
    )

    assert result["dataset"]["row_count"] == 2
    assert any(item["visualization"] == "line" for item in result["proposals"])


def test_invalid_contract_is_rejected() -> None:
    with pytest.raises(ValueError, match="columns"):
        recommend({"name": "Empty", "columns": []})


def assert_no_callable(value: Any) -> None:
    assert not callable(value)
    if isinstance(value, dict):
        for child in value.values():
            assert_no_callable(child)
    elif isinstance(value, list):
        for child in value:
            assert_no_callable(child)
