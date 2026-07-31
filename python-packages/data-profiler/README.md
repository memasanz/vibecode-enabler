# Vibecode Data Profiler

A standalone Python 3.12+ package for deterministic, privacy-aware profiling of
untrusted tabular data. It accepts CSV, JSON object/array, JSON Lines, and XLSX
bytes or binary streams. XLSX ingestion selects the first visible worksheet by
default or a named worksheet supplied by the caller. It rejects macros, external
links, formulas, formula errors, unsafe compression ratios, and oversized
expanded workbooks; it never executes expressions or user code.

## Features

- Bounded file, row, column, cell, detection, sample, cardinality, histogram,
  correlation-column, and correlation-row processing.
- BOM-aware UTF-8/16/32 and conservative UTF-8/Windows-1252 detection.
- Limited CSV delimiter detection for comma, tab, semicolon, and pipe.
- Schema and type inference for null, Boolean, integer, number, date, datetime,
  string, and mixed fields.
- Missingness, uniqueness, cardinality, top values, lengths, numeric
  distributions, quantiles, IQR outliers, date ranges, and bounded Pearson
  correlations.
- Identifier and time-field hints, PII-like name/value warnings, and redacted
  samples.
- Duplicate, constant, mixed-type, missing, high-cardinality, outlier, and
  spreadsheet-formula findings.
- Stable, JSON-serializable output with no timestamps or non-finite numbers.
- Formula-injection-safe CSV export helper.

PII detection is a warning heuristic, not a compliance classifier. Samples are
redacted for detected fields, but callers should still treat profiles as
sensitive metadata.

## Install and test

```powershell
cd python-packages\data-profiler
python -m pip install -e ".[test]"
python -m pytest
```

## CLI

```powershell
data-profiler .\data.csv --pretty
data-profiler .\events.jsonl -o .\profile.json
data-profiler .\sales.xlsx -o .\profile.json
python -m data_profiler .\data.json --max-rows 5000
```

Use `-` as the input path for binary stdin. Exit code `2` indicates invalid
input, a limit violation, or an I/O/configuration error.

## Python API

```python
import json
from data_profiler import ProfileLimits, ingest, profile

limits = ProfileLimits(max_file_bytes=1_000_000, max_rows=10_000)
dataset = ingest(payload_bytes, filename="upload.csv", limits=limits)
result = profile(dataset, limits=limits).to_dict()
safe_json = json.dumps(result, allow_nan=False, sort_keys=True)
```

For spreadsheet-compatible CSV output:

```python
from data_profiler import export_csv

safe_csv = export_csv(dataset.columns, dataset.rows)
```

Cells beginning with `=`, `+`, `-`, `@`, tab, or carriage return are prefixed
with an apostrophe to prevent spreadsheet formula evaluation.

## Default limits

| Limit | Default |
|---|---:|
| File bytes | 10 MiB |
| Rows | 100,000 |
| Columns | 256 |
| Characters per cell | 32,768 |
| Detection sample | 64 KiB |
| Tracked unique values | 10,000 |
| Correlation columns | 20 |
| Correlation rows | 10,000 |
| Redacted sample rows | 10 |
| Top values | 20 |
| Histogram bins | 10 |

Lower these defaults for public upload endpoints. Always enforce an HTTP request
body limit independently; library limits are defense in depth.
