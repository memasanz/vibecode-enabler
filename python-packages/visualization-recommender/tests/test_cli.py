from __future__ import annotations

import json
from pathlib import Path

from visualization_recommender.cli import main


def test_cli_writes_ranked_json(capsys) -> None:
    profile = Path(__file__).parent / "fixtures" / "sales_profile.json"
    assert main([str(profile), "--top-k", "1", "--compact"]) == 0
    output = json.loads(capsys.readouterr().out)
    assert len(output["proposals"]) == 1
    assert output["proposals"][0]["rank"] == 1
