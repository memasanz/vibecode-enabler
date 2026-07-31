from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass(frozen=True, slots=True)
class ProfileLimits:
    max_file_bytes: int = 10 * 1024 * 1024
    max_rows: int = 100_000
    max_columns: int = 256
    max_cell_chars: int = 32_768
    detection_bytes: int = 64 * 1024
    max_unique_values: int = 10_000
    max_correlation_columns: int = 20
    max_correlation_rows: int = 10_000
    max_sample_rows: int = 10
    max_top_values: int = 20
    histogram_bins: int = 10

    def __post_init__(self) -> None:
        for name, value in asdict(self).items():
            if not isinstance(value, int) or value <= 0:
                raise ValueError(f"{name} must be a positive integer")
        if self.detection_bytes > self.max_file_bytes:
            raise ValueError("detection_bytes cannot exceed max_file_bytes")


@dataclass(frozen=True, slots=True)
class Dataset:
    columns: tuple[str, ...]
    rows: tuple[dict[str, Any], ...]
    source_format: str
    encoding: str
    delimiter: str | None = None
    byte_count: int = 0


@dataclass(slots=True)
class DataProfile:
    profile_version: str
    source: dict[str, Any]
    shape: dict[str, int]
    fields: list[dict[str, Any]]
    correlations: list[dict[str, Any]]
    sample_rows: list[dict[str, Any]]
    privacy_warnings: list[dict[str, Any]]
    quality_findings: list[dict[str, Any]]
    dataset_summary: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

