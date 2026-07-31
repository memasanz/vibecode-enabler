from __future__ import annotations

import json

from data_profiler.cli import main


def test_cli_writes_profile(tmp_path) -> None:
    source = tmp_path / "input.csv"
    output = tmp_path / "profile.json"
    source.write_text("id,value\n1,10\n2,20\n", encoding="utf-8")
    assert main([str(source), "--output", str(output), "--pretty"]) == 0
    result = json.loads(output.read_text(encoding="utf-8"))
    assert result["shape"] == {"rows": 2, "columns": 2}


def test_cli_reports_invalid_excel_input(tmp_path, capsys) -> None:
    source = tmp_path / "input.xlsx"
    source.write_bytes(b"not excel")
    assert main([str(source)]) == 2
    assert "invalid Excel workbook" in capsys.readouterr().err
