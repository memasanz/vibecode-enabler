from __future__ import annotations

import ipaddress
import math
import re
import statistics
from collections import Counter
from datetime import date, datetime
from typing import Any

from .errors import LimitExceededError
from .models import DataProfile, Dataset, ProfileLimits

_MISSING = {"", "na", "n/a", "null", "none", "nan", "-", "--"}
_TRUE = {"true", "yes", "y"}
_FALSE = {"false", "no", "n"}
_DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%m/%d/%Y",
    "%d/%m/%Y",
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S%z",
    "%Y-%m-%dT%H:%M:%S.%f",
    "%Y-%m-%dT%H:%M:%S.%f%z",
)
_EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s.]{1,253}\.[^@\s]{2,}$")
_PHONE = re.compile(r"^\+?[\d()\s.-]{7,25}$")
_SSN = re.compile(r"^\d{3}-\d{2}-\d{4}$")
_CARD = re.compile(r"^(?:\d[ -]?){13,19}$")
_PII_NAMES = {
    "email": "email_address",
    "e_mail": "email_address",
    "phone": "phone_number",
    "mobile": "phone_number",
    "ssn": "government_identifier",
    "social_security": "government_identifier",
    "passport": "government_identifier",
    "credit_card": "payment_card",
    "card_number": "payment_card",
    "first_name": "person_name",
    "last_name": "person_name",
    "full_name": "person_name",
    "address": "postal_address",
    "ip_address": "ip_address",
    "date_of_birth": "date_of_birth",
    "dob": "date_of_birth",
}
_ID_NAMES = re.compile(r"(?:^id$|_id$|^id_|uuid|guid|key$|code$)", re.IGNORECASE)
_TIME_NAMES = re.compile(
    r"(date|time|timestamp|created|updated|modified|occurred|year|month|day)",
    re.IGNORECASE,
)


def _is_missing(value: Any) -> bool:
    return value is None or (
        isinstance(value, str) and value.strip().lower() in _MISSING
    )


def _parse_date(text: str) -> datetime | None:
    normalized = text.strip().replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(normalized)
    except ValueError:
        pass
    for fmt in _DATE_FORMATS:
        try:
            parsed = datetime.strptime(normalized, fmt)
            return parsed
        except ValueError:
            continue
    return None


def _classify(value: Any) -> tuple[str, Any]:
    if _is_missing(value):
        return "null", None
    if isinstance(value, bool):
        return "boolean", value
    if isinstance(value, int):
        return "integer", value
    if isinstance(value, float):
        return "number", value
    text = str(value).strip()
    lower = text.lower()
    if lower in _TRUE | _FALSE:
        return "boolean", lower in _TRUE
    if re.fullmatch(r"[+-]?\d+", text):
        try:
            return "integer", int(text)
        except ValueError:
            pass
    if re.fullmatch(
        r"[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?", text
    ):
        try:
            number = float(text)
            if math.isfinite(number):
                return "number", number
        except ValueError:
            pass
    parsed_date = _parse_date(text)
    if parsed_date:
        has_time = any(token in text for token in ("T", ":", " "))
        return ("datetime" if has_time else "date"), parsed_date
    return "string", text


def _quantile(sorted_values: list[float], probability: float) -> float:
    if len(sorted_values) == 1:
        return sorted_values[0]
    position = (len(sorted_values) - 1) * probability
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return sorted_values[lower]
    fraction = position - lower
    return sorted_values[lower] * (1 - fraction) + sorted_values[upper] * fraction


def _round(value: float) -> float:
    result = round(value, 12)
    return 0.0 if result == -0.0 else result


def _numeric_summary(values: list[float], limits: ProfileLimits) -> dict[str, Any]:
    ordered = sorted(values)
    q1, median, q3 = (
        _quantile(ordered, 0.25),
        _quantile(ordered, 0.5),
        _quantile(ordered, 0.75),
    )
    iqr = q3 - q1
    lower, upper = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    minimum, maximum = ordered[0], ordered[-1]
    bins: list[dict[str, Any]] = []
    if minimum == maximum:
        bins.append({"lower": _round(minimum), "upper": _round(maximum), "count": len(values)})
    else:
        width = (maximum - minimum) / limits.histogram_bins
        counts = [0] * limits.histogram_bins
        for value in values:
            index = min(int((value - minimum) / width), limits.histogram_bins - 1)
            counts[index] += 1
        bins = [
            {
                "lower": _round(minimum + index * width),
                "upper": _round(minimum + (index + 1) * width),
                "count": count,
            }
            for index, count in enumerate(counts)
        ]
    return {
        "min": _round(minimum),
        "max": _round(maximum),
        "sum": _round(math.fsum(values)),
        "mean": _round(statistics.fmean(values)),
        "median": _round(median),
        "standard_deviation": _round(statistics.pstdev(values)),
        "quantiles": {
            "p05": _round(_quantile(ordered, 0.05)),
            "p25": _round(q1),
            "p50": _round(median),
            "p75": _round(q3),
            "p95": _round(_quantile(ordered, 0.95)),
        },
        "outlier_count": sum(value < lower or value > upper for value in values),
        "outlier_bounds": {"lower": _round(lower), "upper": _round(upper)},
        "histogram": bins,
    }


def _luhn(text: str) -> bool:
    digits = [int(char) for char in text if char.isdigit()]
    if not 13 <= len(digits) <= 19:
        return False
    checksum = 0
    parity = len(digits) % 2
    for index, digit in enumerate(digits):
        if index % 2 == parity:
            digit *= 2
            if digit > 9:
                digit -= 9
        checksum += digit
    return checksum % 10 == 0


def _pii_kind(name: str, values: list[Any]) -> tuple[str | None, str | None]:
    normalized = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
    for token, kind in _PII_NAMES.items():
        if token == normalized or token in normalized.split("_"):
            return kind, "field_name"
    texts = [str(value).strip() for value in values[:200] if not _is_missing(value)]
    if not texts:
        return None, None
    detectors = (
        ("email_address", lambda value: bool(_EMAIL.fullmatch(value))),
        ("government_identifier", lambda value: bool(_SSN.fullmatch(value))),
        ("payment_card", lambda value: bool(_CARD.fullmatch(value)) and _luhn(value)),
        ("ip_address", _is_ip),
        (
            "phone_number",
            lambda value: bool(_PHONE.fullmatch(value))
            and 7 <= sum(char.isdigit() for char in value) <= 15,
        ),
    )
    threshold = max(2, math.ceil(len(texts) * 0.5))
    for kind, detector in detectors:
        if sum(bool(detector(value)) for value in texts) >= threshold:
            return kind, "value_pattern"
    return None, None


def _is_ip(value: str) -> bool:
    try:
        ipaddress.ip_address(value)
        return True
    except ValueError:
        return False


def _safe_value(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def _correlation(left: list[float], right: list[float]) -> float | None:
    if len(left) < 2 or len(left) != len(right):
        return None
    left_mean, right_mean = statistics.fmean(left), statistics.fmean(right)
    numerator = sum(
        (a - left_mean) * (b - right_mean) for a, b in zip(left, right, strict=True)
    )
    left_ss = sum((value - left_mean) ** 2 for value in left)
    right_ss = sum((value - right_mean) ** 2 for value in right)
    denominator = math.sqrt(left_ss * right_ss)
    return numerator / denominator if denominator else None


def profile(dataset: Dataset, *, limits: ProfileLimits | None = None) -> DataProfile:
    """Create a deterministic, JSON-serializable profile for an ingested dataset."""
    limits = limits or ProfileLimits()
    if dataset.byte_count > limits.max_file_bytes:
        raise LimitExceededError(
            f"dataset exceeds max_file_bytes ({limits.max_file_bytes})"
        )
    if len(dataset.rows) > limits.max_rows:
        raise LimitExceededError(f"dataset exceeds max_rows ({limits.max_rows})")
    if len(dataset.columns) > limits.max_columns:
        raise LimitExceededError(
            f"dataset exceeds max_columns ({limits.max_columns})"
        )
    for row_index, row in enumerate(dataset.rows, 1):
        for column in dataset.columns:
            value = row.get(column)
            if isinstance(value, str) and len(value) > limits.max_cell_chars:
                raise LimitExceededError(
                    f"cell at row {row_index}, column {column!r} exceeds "
                    f"max_cell_chars ({limits.max_cell_chars})"
                )
    row_count = len(dataset.rows)
    fields: list[dict[str, Any]] = []
    privacy: list[dict[str, Any]] = []
    findings: list[dict[str, Any]] = []
    pii_fields: set[str] = set()
    numeric_by_field: dict[str, list[float | None]] = {}

    for column in dataset.columns:
        raw_values = [row.get(column) for row in dataset.rows]
        classified = [_classify(value) for value in raw_values]
        non_null = [(kind, value) for kind, value in classified if kind != "null"]
        type_counts = Counter(kind for kind, _ in non_null)
        if not type_counts:
            inferred = "null"
        elif set(type_counts) <= {"integer", "number"}:
            inferred = "integer" if set(type_counts) == {"integer"} else "number"
        elif len(type_counts) == 1:
            inferred = next(iter(type_counts))
        elif set(type_counts) <= {"date", "datetime"}:
            inferred = "datetime"
        else:
            inferred = "mixed"
        missing_count = row_count - len(non_null)
        display_values = [_safe_value(value) for _, value in non_null]
        counter: Counter[str] = Counter()
        cardinality_capped = False
        for value in display_values:
            key = str(value)
            if key in counter or len(counter) < limits.max_unique_values:
                counter[key] += 1
            else:
                cardinality_capped = True
        unique_count = len(counter)
        field: dict[str, Any] = {
            "name": column,
            "inferred_type": inferred,
            "type_counts": dict(sorted(type_counts.items())),
            "missing_count": missing_count,
            "missing_ratio": _round(missing_count / row_count) if row_count else 0.0,
            "non_null_count": len(non_null),
            "unique_count": unique_count,
            "unique_count_capped": cardinality_capped,
            "uniqueness_ratio": _round(unique_count / len(non_null)) if non_null else 0.0,
        }
        pii_kind, pii_basis = _pii_kind(column, raw_values)
        if pii_kind:
            pii_fields.add(column)
            privacy.append(
                {
                    "field": column,
                    "kind": pii_kind,
                    "basis": pii_basis,
                    "severity": "warning",
                }
            )
            field["pii_like"] = pii_kind
        identifier = bool(
            non_null
            and (
                _ID_NAMES.search(column)
                or (
                    len(non_null) >= 5
                    and not cardinality_capped
                    and unique_count / len(non_null) >= 0.98
                    and inferred in {"integer", "string"}
                )
            )
        )
        field["is_identifier"] = identifier
        field["is_time_field"] = inferred in {"date", "datetime"} or bool(
            _TIME_NAMES.search(column)
        )
        if inferred in {"integer", "number"}:
            numbers = [float(value) for _, value in non_null]
            field["numeric_summary"] = _numeric_summary(numbers, limits)
            numeric_by_field[column] = [
                float(value) if kind in {"integer", "number"} else None
                for kind, value in classified[: limits.max_correlation_rows]
            ]
        elif inferred in {"date", "datetime"}:
            dates = [value for _, value in non_null]
            field["date_summary"] = {
                "min": min(dates).isoformat(),
                "max": max(dates).isoformat(),
            }
        else:
            lengths = [len(str(value)) for value in display_values]
            if lengths:
                field["string_summary"] = {
                    "min_length": min(lengths),
                    "max_length": max(lengths),
                    "mean_length": _round(statistics.fmean(lengths)),
                }
        if not identifier and inferred not in {"null"}:
            field["top_values"] = [
                {"value": value, "count": count}
                for value, count in sorted(
                    counter.items(), key=lambda item: (-item[1], item[0])
                )[: limits.max_top_values]
            ]
        if missing_count:
            severity = "error" if missing_count == row_count else "warning"
            findings.append(
                {
                    "code": "missing_values",
                    "field": column,
                    "severity": severity,
                    "message": f"{missing_count} of {row_count} values are missing",
                }
            )
        if len(non_null) > 1 and unique_count == 1:
            findings.append(
                {
                    "code": "constant_field",
                    "field": column,
                    "severity": "warning",
                    "message": "All non-missing values are identical",
                }
            )
        if inferred == "mixed":
            findings.append(
                {
                    "code": "mixed_types",
                    "field": column,
                    "severity": "warning",
                    "message": "Field contains incompatible value types",
                }
            )
        if (
            len(non_null) >= 20
            and not cardinality_capped
            and unique_count / len(non_null) > 0.9
            and not identifier
        ):
            findings.append(
                {
                    "code": "high_cardinality",
                    "field": column,
                    "severity": "info",
                    "message": "Field has high cardinality",
                }
            )
        if inferred in {"integer", "number"} and field["numeric_summary"]["outlier_count"]:
            findings.append(
                {
                    "code": "numeric_outliers",
                    "field": column,
                    "severity": "info",
                    "message": (
                        f"{field['numeric_summary']['outlier_count']} IQR outliers detected"
                    ),
                }
            )
        if any(
            isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r"))
            for value in raw_values
        ):
            findings.append(
                {
                    "code": "formula_injection_risk",
                    "field": column,
                    "severity": "warning",
                    "message": "Values require neutralization before spreadsheet export",
                }
            )
        fields.append(field)

    correlations: list[dict[str, Any]] = []
    correlation_fields = sorted(numeric_by_field)[: limits.max_correlation_columns]
    for left_index, left_name in enumerate(correlation_fields):
        for right_name in correlation_fields[left_index + 1 :]:
            pairs = [
                (left, right)
                for left, right in zip(
                    numeric_by_field[left_name],
                    numeric_by_field[right_name],
                    strict=True,
                )
                if left is not None and right is not None
            ]
            value = _correlation(
                [pair[0] for pair in pairs], [pair[1] for pair in pairs]
            )
            if value is not None:
                correlations.append(
                    {
                        "field_a": left_name,
                        "field_b": right_name,
                        "pearson": _round(value),
                        "pair_count": len(pairs),
                    }
                )

    row_fingerprints = [
        tuple(str(row.get(column)) for column in dataset.columns)
        for row in dataset.rows
    ]
    duplicate_count = len(row_fingerprints) - len(set(row_fingerprints))
    if duplicate_count:
        findings.append(
            {
                "code": "duplicate_rows",
                "field": None,
                "severity": "warning",
                "message": f"{duplicate_count} duplicate rows detected",
            }
        )
    sample_rows = [
        {
            column: (
                "[REDACTED]"
                if column in pii_fields and not _is_missing(row.get(column))
                else _safe_value(row.get(column))
            )
            for column in dataset.columns
        }
        for row in dataset.rows[: limits.max_sample_rows]
    ]
    findings.sort(
        key=lambda finding: (
            finding["code"],
            "" if finding["field"] is None else finding["field"],
        )
    )
    privacy.sort(key=lambda warning: (warning["field"], warning["kind"]))
    return DataProfile(
        profile_version="1.0",
        source={
            "format": dataset.source_format,
            "encoding": dataset.encoding,
            "delimiter": dataset.delimiter,
            "byte_count": dataset.byte_count,
        },
        shape={"rows": row_count, "columns": len(dataset.columns)},
        fields=fields,
        correlations=correlations,
        sample_rows=sample_rows,
        privacy_warnings=privacy,
        quality_findings=findings,
        dataset_summary={
            "duplicate_row_count": duplicate_count,
            "time_fields": [
                field["name"] for field in fields if field["is_time_field"]
            ],
            "identifier_fields": [
                field["name"] for field in fields if field["is_identifier"]
            ],
        },
    )
