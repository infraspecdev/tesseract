#!/usr/bin/env python3
"""Discover Shield features and their documents by scanning the output folder.

The folders are the source of truth, so nothing has to keep an index file in
step. This is the only module that knows how features are laid out on disk.
Older projects that still use numbered run folders ({N}-{slug}/) are read in
place; nothing is moved or written.

A file or folder that cannot be read, or that is deleted during the scan, is left
out, and everything else is still listed. So only functions that do not raise are
used to look: os.path.isfile and isdir, unlike Path.is_file and is_dir before
Python 3.14, and os.walk.

CLI: uv run shield_index.py --output-dir docs/shield   (prints JSON)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import stat
import sys
from collections.abc import Iterable, Iterator
from datetime import datetime, timezone
from pathlib import Path

SCHEMA_VERSION = "2.1"

# kind -> (flat source, numbered folder, file in it, migrated HTML in outputs/)
_DOCUMENTS: list[tuple[str, str, str | None, str | None, str | None]] = [
    ("research", "research.md", "research", "findings.md", None),
    ("prd", "prd.md", "prd", "prd.md", "prd.html"),
    ("trd", "trd.md", None, None, "trd.html"),
    ("plan", "plan.md", "plan", "plan.html", "plan.html"),
    ("architecture", "plan-architecture.md", "plan", "architecture.html", "plan-architecture.html"),
    ("plan_json", "plan.json", None, None, None),
]

_ARTIFACT_KINDS = {
    "research": "research",
    "prd": "prd",
    "trd": "trd",
    "plan_json": "plan_json",
    "plan_md": "plan",
    "plan_arch_md": "architecture",
}

REVIEW_TYPES = ("prd", "plan", "code")
_NUMBERED_RUN = re.compile(r"^(\d+)-")
_DATED_RUN = re.compile(r"^(\d{4}-\d{2}-\d{2})(?:_(\d+))?$")


def _entries(folder: Path) -> list[Path]:
    """What is in the folder, by name. Empty if it cannot be listed."""
    try:
        return [folder / name for name in sorted(os.listdir(folder))]
    except OSError:
        return []


def _numbered_runs(parent: Path) -> list[Path]:
    """Numbered run folders, oldest first (10-x sorts after 2-x)."""
    runs = [(int(m[1]), d.name, d) for d in _entries(parent)
            if os.path.isdir(d) and (m := _NUMBERED_RUN.match(d.name)) and not _DATED_RUN.match(d.name)]
    return [d for _, _, d in sorted(runs)]


def _dated_key(run: Path) -> tuple[str, int]:
    m = _DATED_RUN.match(run.name)
    return (m[1], int(m[2] or 1)) if m else (run.name, 1)


def _is_migrated_html(page: Path) -> bool:
    """True for HTML an older project kept in outputs/, false for a page
    Shield built. Up to 2.33.0, /shield render built pages there from the Markdown,
    and marked each one. Projects can still have them. They are not documents."""
    if not os.path.isfile(page):
        return False
    try:
        return "data-shield-root=" not in page.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return False


def _find_document(feature: Path, flat: str, run_dir: str | None, run_file: str | None) -> Path | None:
    """The document's source: the flat file, else the newest numbered run."""
    if os.path.isfile(feature / flat):
        return feature / flat
    if run_dir and run_file:
        for run in reversed(_numbered_runs(feature / run_dir)):
            if os.path.isfile(run / run_file):
                return run / run_file
    return None


def review_runs(feature: Path, review_type: str) -> list[Path]:
    """Every review run folder, oldest first: numbered runs, then dated ones."""
    dated = sorted((d for d in _entries(feature / "reviews" / review_type) if os.path.isdir(d)),
                   key=_dated_key)
    return [*_numbered_runs(feature / f"{review_type}-review"), *dated]


def _reviews(feature: Path, review_type: str, output_dir: Path) -> dict:
    entries = [
        {"date": run.name, "path": (run / "summary.md").relative_to(output_dir).as_posix()}
        for run in review_runs(feature, review_type)
        if os.path.isfile(run / "summary.md")
    ]
    if not entries:
        return {"count": 0, "entries": []}
    return {"latest": entries[-1]["date"], "count": len(entries), "entries": entries}


def _has_markdown(folder: Path) -> bool:
    return any(name.endswith(".md") for _, dirs, files in os.walk(folder) for name in (*dirs, *files))


def _sources(feature: Path) -> Iterator[str]:
    """Every file of the feature outside outputs/. Rendered output is not a source."""
    for parent, dirs, files in os.walk(feature):
        if Path(parent) == feature:
            dirs[:] = [d for d in dirs if d != "outputs"]
        yield from (os.path.join(parent, name) for name in files)


def _newest(files: Iterable[str | Path]) -> str | None:
    """The time of the newest file, or None if no file is left."""
    times = []
    for file in files:
        try:
            status = os.stat(file)
        except OSError:
            continue
        if stat.S_ISREG(status.st_mode):
            times.append(status.st_mtime)
    return datetime.fromtimestamp(max(times), tz=timezone.utc).isoformat(timespec="seconds") if times else None


def _feature(feature: Path, output_dir: Path) -> dict | None:
    sources: dict[str, Path] = {}
    migrated: dict[str, Path] = {}
    for kind, flat, run_dir, run_file, html in _DOCUMENTS:
        if found := _find_document(feature, flat, run_dir, run_file):
            sources[kind] = found
        elif html and _is_migrated_html(feature / "outputs" / html):
            migrated[kind] = feature / "outputs" / html
    llds = [p for p in _entries(feature)
            if p.name.startswith("lld-") and p.name.endswith(".md") and os.path.isfile(p)]
    reviews = {rt: _reviews(feature, rt, output_dir) for rt in REVIEW_TYPES}

    has_review = any(_has_markdown(run)
                     for rt in REVIEW_TYPES for run in review_runs(feature, rt))
    updated = _newest(_sources(feature)) or _newest(migrated.values())
    # outputs/ is gitignored and outlives branch switches, so pages that Shield built
    # there never make a folder a feature. An original document there does.
    if not (sources or llds or has_review or migrated) or updated is None:
        return None

    found = {**sources, **migrated}
    documents = [(kind, found[kind]) for kind, *_ in _DOCUMENTS if kind in found]
    documents += [("lld", p) for p in llds]
    return {
        "name": feature.name,
        "artifacts": {
            key: kind in sources and sources[kind].suffix != ".html"
            for key, kind in _ARTIFACT_KINDS.items()
        },
        "documents": [
            {"kind": kind, "path": p.relative_to(output_dir).as_posix(), "format": p.suffix[1:]}
            for kind, p in documents
        ],
        "reviews": reviews,
        "updated": updated,
    }


def scan(output_dir: Path) -> dict:
    """Return every feature under output_dir. A missing folder has none."""
    output_dir = Path(output_dir)
    features = []
    for d in _entries(output_dir):
        if os.path.isdir(d) and d.name != "outputs" and not d.name.startswith("."):
            if feature := _feature(d, output_dir):
                features.append(feature)
    return {"schema_version": SCHEMA_VERSION, "features": features}


def main() -> int:
    ap = argparse.ArgumentParser(description="List Shield features and their documents as JSON.")
    ap.add_argument("--output-dir", type=Path, default=Path("docs/shield"))
    args = ap.parse_args()
    print(json.dumps(scan(args.output_dir), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
