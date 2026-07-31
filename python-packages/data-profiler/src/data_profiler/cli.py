from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .errors import DataProfilerError
from .ingestion import ingest
from .models import ProfileLimits
from .profiler import profile


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="data-profiler",
        description="Safely profile bounded CSV, JSON, JSON Lines, or XLSX data.",
    )
    parser.add_argument("input", type=Path, help="Input file path, or - for stdin")
    parser.add_argument("-o", "--output", type=Path, help="Write profile JSON to this file")
    parser.add_argument("--format", choices=("csv", "json", "jsonl", "ndjson", "xlsx"))
    parser.add_argument("--worksheet", help="XLSX worksheet name; defaults to first visible sheet")
    parser.add_argument("--max-file-bytes", type=int, default=10 * 1024 * 1024)
    parser.add_argument("--max-rows", type=int, default=100_000)
    parser.add_argument("--max-columns", type=int, default=256)
    parser.add_argument("--max-cell-chars", type=int, default=32_768)
    parser.add_argument("--pretty", action="store_true")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        limits = ProfileLimits(
            max_file_bytes=args.max_file_bytes,
            max_rows=args.max_rows,
            max_columns=args.max_columns,
            max_cell_chars=args.max_cell_chars,
            detection_bytes=min(64 * 1024, args.max_file_bytes),
        )
        if str(args.input) == "-":
            source = sys.stdin.buffer
            filename = None
            dataset = ingest(
                source,
                format=args.format,
                worksheet=args.worksheet,
                limits=limits,
            )
        else:
            with args.input.open("rb") as source:
                dataset = ingest(
                    source,
                    format=args.format,
                    filename=args.input.name,
                    worksheet=args.worksheet,
                    limits=limits,
                )
        result = profile(dataset, limits=limits).to_dict()
        text = json.dumps(
            result,
            ensure_ascii=False,
            indent=2 if args.pretty else None,
            sort_keys=True,
            separators=None if args.pretty else (",", ":"),
            allow_nan=False,
        )
        if args.output:
            args.output.write_text(text + "\n", encoding="utf-8")
        else:
            sys.stdout.write(text + "\n")
        return 0
    except (DataProfilerError, OSError, ValueError) as exc:
        print(f"data-profiler: error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
