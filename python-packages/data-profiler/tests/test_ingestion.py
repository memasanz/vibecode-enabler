from __future__ import annotations

import io
import json

import pytest
from openpyxl import Workbook

from data_profiler import (
    InvalidInputError,
    LimitExceededError,
    ProfileLimits,
    detect_delimiter,
    detect_encoding,
    ingest,
)


def test_csv_encoding_delimiter_and_duplicate_headers() -> None:
    dataset = ingest("name;name;city\nAna;7;Málaga\n".encode("cp1252"), format="csv")
    assert dataset.encoding == "cp1252"
    assert dataset.delimiter == ";"
    assert dataset.columns == ("name", "name_2", "city")
    assert dataset.rows[0]["city"] == "Málaga"


def test_json_array_nested_values_are_deterministic_strings() -> None:
    dataset = ingest(
        b'[{"id":1,"meta":{"b":2,"a":1}},{"id":2}]', filename="items.json"
    )
    assert dataset.columns == ("id", "meta")
    assert dataset.rows[0]["meta"] == '{"a":1,"b":2}'
    assert dataset.rows[1]["meta"] is None


def test_json_lines_from_stream() -> None:
    dataset = ingest(
        io.BytesIO(b'{"a":1}\n{"a":2,"b":true}\n'), filename="items.jsonl"
    )
    assert dataset.source_format == "jsonl"
    assert len(dataset.rows) == 2
    assert dataset.rows[1]["b"] is True


@pytest.mark.parametrize(
    ("data", "limit_name", "limits"),
    [
        (b"a\n12345\n", "max_cell_chars", ProfileLimits(max_cell_chars=4)),
        (b"a\n1\n2\n", "max_rows", ProfileLimits(max_rows=1)),
        (b"a,b\n1,2\n", "max_columns", ProfileLimits(max_columns=1)),
        (b"a\n1\n", "max_file_bytes", ProfileLimits(max_file_bytes=3, detection_bytes=3)),
    ],
)
def test_limits_are_enforced(
    data: bytes, limit_name: str, limits: ProfileLimits
) -> None:
    with pytest.raises(LimitExceededError, match=limit_name):
        ingest(data, format="csv", limits=limits)


def test_stream_read_is_bounded() -> None:
    stream = io.BytesIO(b"x" * 100)
    limits = ProfileLimits(max_file_bytes=10, detection_bytes=10)
    with pytest.raises(LimitExceededError):
        ingest(stream, format="csv", limits=limits)
    assert stream.tell() <= 11


def workbook_bytes(*, formula: bool = False) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Sales"
    sheet.append(["region", "amount", "sold_at"])
    sheet.append(["West", "=10+20" if formula else 30, "2026-07-30"])
    other = workbook.create_sheet("Other")
    other.append(["category", "value"])
    other.append(["A", 5])
    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()


def test_xlsx_ingestion_and_worksheet_selection() -> None:
    default = ingest(workbook_bytes(), filename="sales.xlsx")
    assert default.source_format == "xlsx"
    assert default.columns == ("region", "amount", "sold_at")
    assert default.rows[0]["amount"] == 30

    selected = ingest(workbook_bytes(), filename="sales.xlsx", worksheet="Other")
    assert selected.columns == ("category", "value")
    assert selected.rows[0] == {"category": "A", "value": 5}


def test_xlsx_rejects_formulas_and_missing_worksheets() -> None:
    with pytest.raises(InvalidInputError, match="values-only"):
        ingest(workbook_bytes(formula=True), filename="sales.xlsx")
    with pytest.raises(InvalidInputError, match="worksheet not found"):
        ingest(workbook_bytes(), filename="sales.xlsx", worksheet="Missing")


def test_rejects_unsupported_and_unsafe_formats() -> None:
    with pytest.raises(InvalidInputError, match="invalid Excel"):
        ingest(b"not an xlsx", filename="book.xlsx")
    with pytest.raises(InvalidInputError, match="only CSV"):
        ingest(b"pickle", format="pickle")


def test_rejects_nonfinite_duplicate_keys_and_non_object_json() -> None:
    with pytest.raises(InvalidInputError, match="non-finite"):
        ingest(b'[{"a":NaN}]', format="json")
    with pytest.raises(InvalidInputError, match="duplicate"):
        ingest(b'[{"a":1,"a":2}]', format="json")
    with pytest.raises(InvalidInputError, match="array of objects"):
        ingest(b"[1,2]", format="json")


def test_detection_helpers_are_bounded_and_predictable() -> None:
    assert detect_encoding(b"\xef\xbb\xbfhello") == "utf-8-sig"
    assert detect_delimiter("a|b\n1|2\n") == "|"
    assert json.loads(json.dumps({"encoding": detect_encoding(b"plain")})) == {
        "encoding": "utf-8"
    }
