from __future__ import annotations

import csv
import io
from collections.abc import Iterable, Mapping
from typing import Any


FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_export_cell(value: Any) -> str:
    """Return a spreadsheet-formula-safe string representation."""
    if value is None:
        return ""
    text = str(value)
    return f"'{text}" if text.startswith(FORMULA_PREFIXES) else text


def export_csv(
    columns: Iterable[str], rows: Iterable[Mapping[str, Any]], *, delimiter: str = ","
) -> str:
    """Export rows to CSV while neutralizing spreadsheet formulas."""
    output = io.StringIO(newline="")
    column_list = list(columns)
    writer = csv.writer(output, delimiter=delimiter, lineterminator="\n")
    writer.writerow(sanitize_export_cell(column) for column in column_list)
    for row in rows:
        writer.writerow(sanitize_export_cell(row.get(column)) for column in column_list)
    return output.getvalue()

