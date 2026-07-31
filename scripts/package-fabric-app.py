from __future__ import annotations

import argparse
import json
import re
import shutil
import tempfile
import uuid
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from urllib.parse import urlparse


PLACEHOLDERS = {
    "{{ORGANIZATION}}": "organization",
    "{{ENTRA_FRONTEND_APP_ID}}": "entra_app_id",
    "{{FRONTEND_URL}}": "frontend_url",
    "{{SUPPORT_URL}}": "support_url",
    "{{DOCUMENTATION_URL}}": "documentation_url",
}


def https_url(value: str, label: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password:
        raise ValueError(f"{label} must be an absolute HTTPS URL without credentials")
    return value.rstrip("/")


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build a Fabric workload manifest package.")
    parser.add_argument("--source", type=Path, default=Path("fabric-app"))
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--organization", required=True)
    parser.add_argument("--entra-app-id", required=True)
    parser.add_argument("--frontend-url", required=True)
    parser.add_argument("--support-url", required=True)
    parser.add_argument("--documentation-url", required=True)
    return parser.parse_args()


def package(args: argparse.Namespace) -> None:
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9]{1,31}", args.organization):
        raise ValueError("organization must be 2-32 alphanumeric characters starting with a letter")
    uuid.UUID(args.entra_app_id)
    values = {
        "organization": args.organization,
        "entra_app_id": args.entra_app_id,
        "frontend_url": https_url(args.frontend_url, "frontend-url"),
        "support_url": https_url(args.support_url, "support-url"),
        "documentation_url": https_url(args.documentation_url, "documentation-url"),
    }
    source = args.source.resolve()
    if not (source / "BE" / "WorkloadManifest.xml").is_file():
        raise ValueError("source is missing BE/WorkloadManifest.xml")
    if not (source / "FE" / "Product.json").is_file():
        raise ValueError("source is missing FE/Product.json")

    with tempfile.TemporaryDirectory() as temporary:
        root = Path(temporary)
        for folder, suffix in (("BE", ".xml"), ("FE", ".json")):
            target = root / folder
            target.mkdir()
            for item in sorted((source / folder).iterdir()):
                if not item.is_file() or item.suffix.lower() != suffix:
                    raise ValueError(f"{folder} contains unsupported file: {item.name}")
                if not re.fullmatch(r"[A-Za-z0-9-]{1,32}\.(xml|json)", item.name):
                    raise ValueError(f"invalid Fabric manifest filename: {item.name}")
                text = item.read_text(encoding="utf-8")
                for placeholder, key in PLACEHOLDERS.items():
                    text = text.replace(placeholder, values[key])
                if "{{" in text or "}}" in text:
                    raise ValueError(f"unresolved placeholder in {folder}/{item.name}")
                (target / item.name).write_text(text, encoding="utf-8", newline="\n")

        for item in (root / "BE").glob("*.xml"):
            ET.parse(item)
        for item in (root / "FE").glob("*.json"):
            json.loads(item.read_text(encoding="utf-8"))

        args.output.parent.mkdir(parents=True, exist_ok=True)
        archive_path = args.output.with_suffix(".zip")
        if archive_path.exists():
            archive_path.unlink()
        shutil.make_archive(str(archive_path.with_suffix("")), "zip", root)
        archive_path.replace(args.output)
        if args.output.stat().st_size > 20 * 1024 * 1024:
            args.output.unlink()
            raise ValueError("Fabric workload package exceeds 20 MiB")
        with zipfile.ZipFile(args.output) as archive:
            roots = {name.split("/", 1)[0] for name in archive.namelist() if name}
            if roots != {"BE", "FE"}:
                raise ValueError("Fabric package may contain only BE and FE roots")


if __name__ == "__main__":
    package(arguments())
