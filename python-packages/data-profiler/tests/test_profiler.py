from __future__ import annotations

import json

import pytest

from data_profiler import (
    Dataset,
    LimitExceededError,
    ProfileLimits,
    export_csv,
    ingest,
    profile,
)


def _field(result: dict, name: str) -> dict:
    return next(field for field in result["fields"] if field["name"] == name)


def test_full_profile_is_deterministic_and_json_serializable() -> None:
    data = b"""id,email,score,score2,created,category,constant
1,a@example.com,1,2,2025-01-01,A,x
2,b@example.com,2,4,2025-01-02,A,x
3,c@example.com,3,6,2025-01-03,B,x
4,d@example.com,100,200,2025-01-04,,x
4,d@example.com,100,200,2025-01-04,,x
"""
    dataset = ingest(data, format="csv")
    first = profile(dataset).to_dict()
    second = profile(dataset).to_dict()
    assert first == second
    json.dumps(first, allow_nan=False, sort_keys=True)

    assert first["shape"] == {"rows": 5, "columns": 7}
    assert _field(first, "id")["is_identifier"] is True
    assert _field(first, "email")["pii_like"] == "email_address"
    assert _field(first, "created")["is_time_field"] is True
    assert _field(first, "score")["numeric_summary"]["outlier_count"] == 0
    score_pair = next(
        item
        for item in first["correlations"]
        if {item["field_a"], item["field_b"]} == {"score", "score2"}
    )
    assert score_pair["pearson"] == 1.0
    assert first["sample_rows"][0]["email"] == "[REDACTED]"
    codes = {finding["code"] for finding in first["quality_findings"]}
    assert {"constant_field", "duplicate_rows", "missing_values"} <= codes


def test_type_inference_and_summaries() -> None:
    dataset = ingest(
        b"""flag,count,amount,when,label
true,1,1.5,2024-01-01,red
false,2,2.5,2024-01-02,blue
yes,3,3.5,2024-01-03,red
""",
        format="csv",
    )
    result = profile(dataset).to_dict()
    assert _field(result, "flag")["inferred_type"] == "boolean"
    assert _field(result, "count")["inferred_type"] == "integer"
    assert _field(result, "amount")["numeric_summary"]["mean"] == 2.5
    assert _field(result, "when")["date_summary"]["min"] == "2024-01-01T00:00:00"
    assert _field(result, "label")["top_values"][0] == {"value": "red", "count": 2}


def test_pii_pattern_detection_and_redaction() -> None:
    dataset = ingest(
        b"""contact,remote
one@example.com,192.0.2.1
two@example.com,198.51.100.2
""",
        format="csv",
    )
    result = profile(dataset).to_dict()
    kinds = {warning["kind"] for warning in result["privacy_warnings"]}
    assert {"email_address", "ip_address"} <= kinds
    assert result["sample_rows"][0] == {
        "contact": "[REDACTED]",
        "remote": "[REDACTED]",
    }


def test_sample_and_correlations_are_bounded() -> None:
    columns = ",".join(f"n{i}" for i in range(5))
    rows = "\n".join(",".join(str(i + j) for j in range(5)) for i in range(20))
    dataset = ingest(f"{columns}\n{rows}\n".encode(), format="csv")
    limits = ProfileLimits(
        max_sample_rows=3, max_correlation_columns=2, max_correlation_rows=4
    )
    result = profile(dataset, limits=limits).to_dict()
    assert len(result["sample_rows"]) == 3
    assert len(result["correlations"]) == 1
    assert result["correlations"][0]["pair_count"] == 4


def test_cardinality_tracking_is_bounded() -> None:
    dataset = ingest(b"value\na\nb\nc\nd\n", format="csv")
    result = profile(
        dataset, limits=ProfileLimits(max_unique_values=2)
    ).to_dict()
    field = _field(result, "value")
    assert field["unique_count"] == 2
    assert field["unique_count_capped"] is True


def test_formula_injection_safe_export_and_finding() -> None:
    dataset = ingest(b"name,value\nalice,=2+2\nbob,@SUM(A1:A2)\n", format="csv")
    result = profile(dataset).to_dict()
    assert any(
        finding["code"] == "formula_injection_risk"
        for finding in result["quality_findings"]
    )
    exported = export_csv(dataset.columns, dataset.rows)
    assert "'=2+2" in exported
    assert "'@SUM(A1:A2)" in exported


def test_profile_revalidates_manually_constructed_datasets() -> None:
    dataset = Dataset(
        columns=("value",),
        rows=({"value": "too long"},),
        source_format="csv",
        encoding="utf-8",
        byte_count=8,
    )
    with pytest.raises(LimitExceededError, match="max_cell_chars"):
        profile(
            dataset,
            limits=ProfileLimits(
                max_file_bytes=20, detection_bytes=20, max_cell_chars=3
            ),
        )
