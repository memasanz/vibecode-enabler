"""Exercise the coding-agent chat loop against the running data-agent API.

Usage: python scripts/acceptance-agent-chat.py [base_url]

Uploads one worksheet, then sends an edit instruction and reports whether the
agent returned a structured dashboard patch that the browser could apply.
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
import uuid
from pathlib import Path

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/")
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def post_json(path: str, body: dict, token: str | None = None) -> dict:
    req = urllib.request.Request(
        f"{BASE}{path}", data=json.dumps(body).encode(), method="POST"
    )
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("X-Session-Token", token)
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.loads(response.read() or b"{}")


def get_json(path: str, token: str) -> dict:
    req = urllib.request.Request(f"{BASE}{path}")
    req.add_header("X-Session-Token", token)
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.loads(response.read() or b"{}")


def upload(path: str, token: str, book: Path, worksheet: str) -> dict:
    boundary = f"----vibecode{uuid.uuid4().hex}"
    payload = book.read_bytes()
    body = b"".join(
        [
            f"--{boundary}\r\n".encode()
            + f'Content-Disposition: form-data; name="worksheet"\r\n\r\n{worksheet}\r\n'.encode(),
            f"--{boundary}\r\n".encode()
            + f'Content-Disposition: form-data; name="file"; filename="{book.name}"\r\n'.encode()
            + f"Content-Type: {XLSX_MIME}\r\n\r\n".encode()
            + payload
            + b"\r\n",
            f"--{boundary}--\r\n".encode(),
        ]
    )
    req = urllib.request.Request(f"{BASE}{path}", data=body, method="POST")
    req.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
    req.add_header("X-Session-Token", token)
    with urllib.request.urlopen(req, timeout=120) as response:
        return json.loads(response.read() or b"{}")


def stream_chat(path: str, token: str, body: dict, timeout: int = 300) -> list[tuple[str, dict]]:
    req = urllib.request.Request(
        f"{BASE}{path}", data=json.dumps(body).encode(), method="POST"
    )
    req.add_header("Content-Type", "application/json")
    req.add_header("X-Session-Token", token)
    events: list[tuple[str, dict]] = []
    with urllib.request.urlopen(req, timeout=timeout) as response:
        event = "message"
        for raw in response:
            line = raw.decode(errors="replace").rstrip("\r\n")
            if line.startswith("event:"):
                event = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                payload = line.split(":", 1)[1].strip()
                try:
                    events.append((event, json.loads(payload)))
                except json.JSONDecodeError:
                    events.append((event, {"raw": payload}))
    return events


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    book = root / "sample-data" / "retail-operations.xlsx"
    workspace = f"agentcheck-{uuid.uuid4().hex[:8]}"
    session = post_json(f"/v1/workspaces/{workspace}/sessions", {"session_id": None})
    token = session["access_token"]
    base = f"/v1/workspaces/{workspace}/sessions/{session['session_id']}"

    uploaded = upload(f"{base}/datasets", token, book, "Transactions")
    dataset = uploaded["dataset_id"]
    proposals = get_json(f"{base}/datasets/{dataset}/proposals", token)["proposals"]
    active = [item["id"] for item in proposals[:4]]
    print(f"uploaded {book.name}: {uploaded['shape']}, {len(proposals)} proposals")

    instruction = (
        "Rename the report to 'Retail Operations Review' and give every chart "
        "a clear, specific title."
    )
    body = {
        "message": instruction,
        "dataset_id": dataset,
        "dashboard": {
            "title": "Retail Operations",
            "style": "corporate",
            "scope": "dashboard",
            "active_proposal_ids": active,
        },
    }

    print(f"\nsending: {instruction}")
    try:
        events = stream_chat(f"{base}/chat", token, body)
    except urllib.error.HTTPError as error:
        print(f"[FAIL] HTTP {error.code}: {error.read().decode(errors='replace')[:400]}")
        return 1

    names = [name for name, _ in events]
    print(f"events: {len(names)} total -> {sorted(set(names))}")

    errors = [data for name, data in events if name == "error"]
    if errors:
        print(f"[FAIL] agent error: {errors}")
        return 1

    patches = [data for name, data in events if name == "proposal"]
    text = "".join(
        str(data.get("content", "")) for name, data in events if name == "delta"
    )
    if text.strip():
        print(f"\nagent reply: {text.strip()[:500]}")
    if not patches:
        print("\n[FAIL] agent returned no structured patch; preview would not change")
        return 1

    operations = [op for patch in patches for op in patch.get("operations", [])]
    if not operations:
        print(f"\n[FAIL] patch carried no operations: {json.dumps(patches)[:300]}")
        return 1
    print(f"\n[OK] {len(operations)} operation(s):")
    for op in operations:
        print(f"  - {json.dumps(op)[:220]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
