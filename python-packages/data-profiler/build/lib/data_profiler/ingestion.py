from __future__ import annotations

import codecs
import csv
import io
import json
import zipfile
from collections.abc import Callable
from datetime import date, datetime
from pathlib import Path
from typing import Any, BinaryIO

from .errors import InvalidInputError, LimitExceededError
from .models import Dataset, ProfileLimits

_DELIMITERS = (",", "\t", ";", "|")


def _read_bounded(source: bytes | bytearray | memoryview | BinaryIO, limit: int) -> bytes:
    if isinstance(source, (bytes, bytearray, memoryview)):
        data = bytes(source)
        if len(data) > limit:
            raise LimitExceededError(f"input exceeds max_file_bytes ({limit})")
        return data
    read = getattr(source, "read", None)
    if not callable(read):
        raise TypeError("source must be bytes-like or a binary stream")
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = read(min(64 * 1024, limit - total + 1))
        if not chunk:
            break
        if not isinstance(chunk, bytes):
            raise TypeError("stream must return bytes")
        total += len(chunk)
        if total > limit:
            raise LimitExceededError(f"input exceeds max_file_bytes ({limit})")
        chunks.append(chunk)
    return b"".join(chunks)


def detect_encoding(data: bytes, detection_bytes: int = 64 * 1024) -> str:
    sample = data[:detection_bytes]
    if sample.startswith(codecs.BOM_UTF8):
        return "utf-8-sig"
    if sample.startswith(codecs.BOM_UTF32_LE) or sample.startswith(codecs.BOM_UTF32_BE):
        return "utf-32"
    if sample.startswith(codecs.BOM_UTF16_LE) or sample.startswith(codecs.BOM_UTF16_BE):
        return "utf-16"
    try:
        sample.decode("utf-8", errors="strict")
        return "utf-8"
    except UnicodeDecodeError:
        try:
            sample.decode("cp1252", errors="strict")
            return "cp1252"
        except UnicodeDecodeError as exc:
            raise InvalidInputError("unable to detect a supported text encoding") from exc


def detect_delimiter(text: str, detection_chars: int = 64 * 1024) -> str:
    sample = text[:detection_chars]
    lines = [line for line in sample.splitlines()[:50] if line.strip()]
    if not lines:
        return ","
    try:
        dialect = csv.Sniffer().sniff("\n".join(lines), delimiters="".join(_DELIMITERS))
        return dialect.delimiter
    except csv.Error:
        scores = {
            delimiter: (sum(line.count(delimiter) for line in lines), delimiter)
            for delimiter in _DELIMITERS
        }
        best = max(scores, key=scores.get)
        return best if scores[best][0] else ","


def _bounded_cell(value: Any, limits: ProfileLimits, *, row: int, column: str) -> Any:
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, (dict, list)):
        value = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    elif not isinstance(value, str):
        value = str(value)
    if len(value) > limits.max_cell_chars:
        raise LimitExceededError(
            f"cell at row {row}, column {column!r} exceeds max_cell_chars "
            f"({limits.max_cell_chars})"
        )
    return value


def _unique_columns(raw: list[Any], limits: ProfileLimits) -> tuple[str, ...]:
    if len(raw) > limits.max_columns:
        raise LimitExceededError(f"input exceeds max_columns ({limits.max_columns})")
    used: set[str] = set()
    columns: list[str] = []
    for index, value in enumerate(raw, 1):
        base = str(value).strip() if value is not None else ""
        base = base or f"column_{index}"
        if len(base) > limits.max_cell_chars:
            raise LimitExceededError("column name exceeds max_cell_chars")
        candidate = base
        suffix = 2
        while candidate in used:
            candidate = f"{base}_{suffix}"
            suffix += 1
        used.add(candidate)
        columns.append(candidate)
    return tuple(columns)


def _parse_csv(data: bytes, limits: ProfileLimits, encoding: str) -> Dataset:
    try:
        text = data.decode(encoding, errors="strict")
    except UnicodeDecodeError as exc:
        raise InvalidInputError(f"invalid {encoding} input") from exc
    delimiter = detect_delimiter(text, limits.detection_bytes)
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter, strict=True)
    try:
        header = next(reader)
    except StopIteration as exc:
        raise InvalidInputError("CSV input is empty") from exc
    except csv.Error as exc:
        raise InvalidInputError(f"invalid CSV: {exc}") from exc
    columns = _unique_columns(header, limits)
    rows: list[dict[str, Any]] = []
    try:
        for row_number, raw_row in enumerate(reader, 2):
            if row_number - 1 > limits.max_rows:
                raise LimitExceededError(f"input exceeds max_rows ({limits.max_rows})")
            if len(raw_row) > limits.max_columns or len(raw_row) > len(columns):
                raise LimitExceededError(
                    f"CSV row {row_number} exceeds declared/max columns"
                )
            padded = raw_row + [""] * (len(columns) - len(raw_row))
            rows.append(
                {
                    column: _bounded_cell(value, limits, row=row_number, column=column)
                    for column, value in zip(columns, padded, strict=True)
                }
            )
    except csv.Error as exc:
        raise InvalidInputError(f"invalid CSV: {exc}") from exc
    return Dataset(columns, tuple(rows), "csv", encoding, delimiter, len(data))


def _reject_constant(value: str) -> None:
    raise InvalidInputError(f"non-finite JSON number is not allowed: {value}")


def _reject_duplicate_pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise InvalidInputError(f"duplicate JSON object key: {key!r}")
        result[key] = value
    return result


def _json_loads(text: str) -> Any:
    try:
        return json.loads(
            text,
            parse_constant=_reject_constant,
            object_pairs_hook=_reject_duplicate_pairs,
        )
    except InvalidInputError:
        raise
    except (json.JSONDecodeError, RecursionError) as exc:
        raise InvalidInputError(f"invalid JSON: {exc}") from exc


def _dataset_from_records(
    records: list[Any],
    *,
    limits: ProfileLimits,
    source_format: str,
    encoding: str,
    byte_count: int,
) -> Dataset:
    if len(records) > limits.max_rows:
        raise LimitExceededError(f"input exceeds max_rows ({limits.max_rows})")
    if any(not isinstance(record, dict) for record in records):
        raise InvalidInputError("JSON must contain an object, an array of objects, or JSON Lines")
    raw_columns: list[str] = []
    seen: set[str] = set()
    for record in records:
        for key in record:
            key_text = str(key)
            if key_text not in seen:
                seen.add(key_text)
                raw_columns.append(key_text)
                if len(raw_columns) > limits.max_columns:
                    raise LimitExceededError(
                        f"input exceeds max_columns ({limits.max_columns})"
                    )
    columns = _unique_columns(raw_columns, limits)
    if not columns and records:
        raise InvalidInputError("JSON objects must contain at least one field")
    rows = tuple(
        {
            column: _bounded_cell(record.get(column), limits, row=index, column=column)
            for column in columns
        }
        for index, record in enumerate(records, 1)
    )
    return Dataset(columns, rows, source_format, encoding, None, byte_count)


def _parse_json(data: bytes, limits: ProfileLimits, encoding: str) -> Dataset:
    try:
        text = data.decode(encoding, errors="strict")
    except UnicodeDecodeError as exc:
        raise InvalidInputError(f"invalid {encoding} input") from exc
    stripped = text.strip()
    if not stripped:
        raise InvalidInputError("JSON input is empty")
    if stripped.startswith("[") or stripped.startswith("{"):
        document = _json_loads(stripped)
        records = document if isinstance(document, list) else [document]
    else:
        records = [_json_loads(line) for line in text.splitlines() if line.strip()]
    return _dataset_from_records(
        records,
        limits=limits,
        source_format="json",
        encoding=encoding,
        byte_count=len(data),
    )


def _parse_json_lines(data: bytes, limits: ProfileLimits, encoding: str) -> Dataset:
    try:
        text = data.decode(encoding, errors="strict")
    except UnicodeDecodeError as exc:
        raise InvalidInputError(f"invalid {encoding} input") from exc
    records = [_json_loads(line) for line in text.splitlines() if line.strip()]
    if not records:
        raise InvalidInputError("JSON Lines input is empty")
    return _dataset_from_records(
        records,
        limits=limits,
        source_format="jsonl",
        encoding=encoding,
        byte_count=len(data),
    )


def _excel_value(value: Any) -> Any:
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return value


def _parse_xlsx(
    data: bytes,
    limits: ProfileLimits,
    _: str,
    *,
    worksheet: str | None = None,
) -> Dataset:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            names = {entry.filename.lower() for entry in entries}
            if any(
                name.endswith("vbaproject.bin") or name.startswith("xl/externallinks/")
                for name in names
            ):
                raise InvalidInputError(
                    "Excel workbooks with macros or external links are not allowed"
                )
            expanded_bytes = sum(entry.file_size for entry in entries)
            if expanded_bytes > max(100 * 1024 * 1024, limits.max_file_bytes * 20):
                raise LimitExceededError("Excel workbook exceeds expanded size limit")
            compressed_bytes = max(1, sum(entry.compress_size for entry in entries))
            if expanded_bytes / compressed_bytes > 100:
                raise LimitExceededError("Excel workbook compression ratio is unsafe")
    except zipfile.BadZipFile as exc:
        raise InvalidInputError("invalid Excel workbook") from exc

    try:
        from openpyxl import load_workbook
        from openpyxl.utils.exceptions import InvalidFileException

        workbook = load_workbook(
            io.BytesIO(data),
            read_only=True,
            data_only=False,
            keep_links=False,
        )
    except (InvalidFileException, KeyError, OSError, ValueError, zipfile.BadZipFile) as exc:
        raise InvalidInputError("invalid Excel workbook") from exc

    try:
        if worksheet is not None:
            if worksheet not in workbook.sheetnames:
                raise InvalidInputError(f"Excel worksheet not found: {worksheet}")
            sheet = workbook[worksheet]
        else:
            sheet = next(
                (candidate for candidate in workbook.worksheets if candidate.sheet_state == "visible"),
                None,
            )
            if sheet is None:
                raise InvalidInputError("Excel workbook has no visible worksheets")

        rows = sheet.iter_rows(values_only=False)
        header_cells = next(rows, None)
        if header_cells is None:
            raise InvalidInputError("Excel worksheet is empty")
        if len(header_cells) > limits.max_columns:
            raise LimitExceededError(f"input exceeds max_columns ({limits.max_columns})")
        if any(cell.data_type == "f" for cell in header_cells):
            raise InvalidInputError("Excel formulas are not allowed; upload values-only data")
        if any(cell.data_type == "e" for cell in header_cells):
            raise InvalidInputError("Excel formula errors are not allowed")
        columns = _unique_columns(
            [_excel_value(cell.value) for cell in header_cells],
            limits,
        )
        records: list[dict[str, Any]] = []
        for row_number, cells in enumerate(rows, 2):
            if row_number - 1 > limits.max_rows:
                raise LimitExceededError(f"input exceeds max_rows ({limits.max_rows})")
            if len(cells) > limits.max_columns:
                raise LimitExceededError(f"input exceeds max_columns ({limits.max_columns})")
            if any(cell.data_type == "f" for cell in cells):
                raise InvalidInputError(
                    f"Excel formula found at row {row_number}; upload values-only data"
                )
            if any(cell.data_type == "e" for cell in cells):
                raise InvalidInputError(f"Excel formula error found at row {row_number}")
            values = [_excel_value(cell.value) for cell in cells[: len(columns)]]
            values.extend([None] * (len(columns) - len(values)))
            records.append(
                {
                    column: _bounded_cell(value, limits, row=row_number, column=column)
                    for column, value in zip(columns, values, strict=True)
                }
            )
        return Dataset(
            columns=columns,
            rows=tuple(records),
            source_format="xlsx",
            encoding="binary",
            byte_count=len(data),
        )
    finally:
        workbook.close()


def ingest(
    source: bytes | bytearray | memoryview | BinaryIO,
    *,
    format: str | None = None,
    filename: str | None = None,
    worksheet: str | None = None,
    limits: ProfileLimits | None = None,
) -> Dataset:
    """Safely ingest bounded CSV, JSON, JSON Lines, or XLSX bytes."""
    limits = limits or ProfileLimits()
    data = _read_bounded(source, limits.max_file_bytes)
    selected = format.lower().lstrip(".") if format else None
    if selected is None and filename:
        suffix = Path(filename).suffix.lower()
        selected = "jsonl" if suffix in {".jsonl", ".ndjson"} else suffix.lstrip(".")
    if selected is None:
        if data.startswith(b"PK\x03\x04"):
            selected = "xlsx"
        else:
            encoding = detect_encoding(data, limits.detection_bytes)
            sample = data[: limits.detection_bytes].decode(encoding, errors="strict").lstrip()
            selected = "json" if sample.startswith(("[", "{")) else "csv"
    if selected == "xlsx":
        return _parse_xlsx(data, limits, "binary", worksheet=worksheet)
    encoding = detect_encoding(data, limits.detection_bytes)
    parsers: dict[str, Callable[[bytes, ProfileLimits, str], Dataset]] = {
        "csv": _parse_csv,
        "json": _parse_json,
        "jsonl": _parse_json_lines,
        "ndjson": _parse_json_lines,
    }
    if selected not in parsers:
        raise InvalidInputError(
            "unsupported format; only CSV, JSON, JSON Lines, and XLSX are allowed"
        )
    return parsers[selected](data, limits, encoding)
