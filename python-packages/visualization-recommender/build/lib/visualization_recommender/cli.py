from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Sequence

from .recommender import recommend


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="visualization-recommender",
        description="Rank explainable, ECharts-safe visualization proposals from a dataset profile.",
    )
    parser.add_argument("profile", help="JSON profile path, or - to read stdin")
    parser.add_argument("--top-k", type=int, default=None, help="Return at most this many proposals")
    parser.add_argument("--compact", action="store_true", help="Emit compact JSON")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.profile == "-":
            payload = json.load(sys.stdin)
        else:
            with Path(args.profile).open(encoding="utf-8") as stream:
                payload = json.load(stream)
        result = recommend(payload, top_k=args.top_k)
        json.dump(
            result,
            sys.stdout,
            indent=None if args.compact else 2,
            separators=(",", ":") if args.compact else None,
            sort_keys=True,
        )
        sys.stdout.write("\n")
        return 0
    except (OSError, json.JSONDecodeError, ValueError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())

