"""Exercise every sample workbook through the running data-agent API.

Usage: python scripts/acceptance-workbooks.py [base_url]

Creates an isolated session per workbook, uploads each worksheet, and reports
the resulting profile shape and visualization proposals. Read-only against the
API; no data is written anywhere else.
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
import uuid
import zipfile
from pathlib import Path
from xml.etree import ElementTree

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/")
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def request(method: str, path: str, *, token: str | None = None, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{BASE}{path}", data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("X-Session-Token", token)
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.loads(response.read() or b"{}")


def upload(path: str, token: str, filename: str, payload: bytes, worksheet: str) -> dict:
    boundary = f"----vibecode{uuid.uuid4().hex}"
    parts = [
        f"--{boundary}\r\n".encode()
        + f'Content-Disposition: form-data; name="worksheet"\r\n\r\n{worksheet}\r\n'.encode(),
        f"--{boundary}\r\n".encode()
        + f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'.encode()
        + f"Content-Type: {XLSX_MIME}\r\n\r\n".encode()
        + payload
        + b"\r\n",
        f"--{boundary}--\r\n".encode(),
    ]
    req = urllib.request.Request(f"{BASE}{path}", data=b"".join(parts), method="POST")
    req.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
    req.add_header("X-Session-Token", token)
    with urllib.request.urlopen(req, timeout=120) as response:
        return json.loads(response.read() or b"{}")


def worksheets(path: Path) -> list[str]:
    with zipfile.ZipFile(path) as archive:
        root = ElementTree.fromstring(archive.read("xl/workbook.xml"))
    return [
        name
        for sheet in root.iter(f"{NS}sheet")
        if (name := sheet.get("name"))
    ]


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    books = sorted((root / "sample-data").glob("*.xlsx"))
    if not books:
        print("no workbooks found")
        return 1

    failures = 0
    for book in books:
        workspace = f"acceptance-{uuid.uuid4().hex[:8]}"
        session = request(
            "POST",
            f"/v1/workspaces/{workspace}/sessions",
            body={"session_id": None},
        )
        token = session["access_token"]
        base = f"/v1/workspaces/{workspace}/sessions/{session['session_id']}"
        payload = book.read_bytes()
        print(f"\n=== {book.name} ({len(payload):,} bytes) ===")

        for sheet in worksheets(book):
            try:
                result = upload(f"{base}/datasets", token, book.name, payload, sheet)
            except urllib.error.HTTPError as error:
                detail = error.read().decode(errors="replace")[:200]
                print(f"  [FAIL] {sheet}: HTTP {error.code} {detail}")
                failures += 1
                continue

            dataset = result["dataset_id"]
            shape = result["shape"]
            rows, columns = shape["rows"], shape["columns"]
            proposals = request("GET", f"{base}/datasets/{dataset}/proposals", token=token)
            kinds = [item["visualization"] for item in proposals["proposals"]]
            charted = sum(1 for item in proposals["proposals"] if item.get("echarts_options"))
            print(
                f"  [OK] {sheet}: {rows} rows x {columns} cols -> "
                f"{len(kinds)} proposals ({charted} renderable) {kinds}"
            )
            if not kinds:
                print(f"  [FAIL] {sheet}: no visualization proposals generated")
                failures += 1
            elif charted == 0:
                print(f"  [FAIL] {sheet}: no proposal produced renderable chart options")
                failures += 1

    print(f"\n{'FAILED' if failures else 'PASSED'}: {failures} failure(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
