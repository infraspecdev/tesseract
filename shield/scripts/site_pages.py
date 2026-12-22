"""Map indexed Shield documents to the pages of the static HTML site.

Used only by /shield render. shield_index says what exists; this module says
which HTML page it becomes and how the site links to it.
"""
from __future__ import annotations

from pathlib import Path

from shield_index import REVIEW_TYPES, review_runs, scan

# kind -> (label, page name under outputs/, search tag)
_PAGES = {
    "research": ("Research", "research", "research"),
    "prd": ("PRD", "prd", "prd"),
    "trd": ("TRD", "trd", "trd"),
    "plan": ("Plan", "plan", "plan"),
    "architecture": ("Architecture", "plan-architecture", "arch"),
}


def _page(feature: str, doc: dict) -> dict:
    """Label, href and tag for one document. href is relative to the output dir."""
    path = Path(doc["path"])
    if doc["kind"] == "plan_json":
        return {"label": "Sidecar JSON", "href": doc["path"], "tag": "json"}
    if doc["kind"] == "lld":
        label, page, tag = f"LLD: {path.stem.removeprefix('lld-')}", path.stem, "lld"
    else:
        label, page, tag = _PAGES[doc["kind"]]
    href = f"{feature}/outputs/{page}.html" if doc["format"] == "md" else doc["path"]
    return {"label": label, "href": href, "tag": tag}


def render_jobs(output_dir: Path) -> list[tuple[Path, Path, str]]:
    """(Markdown source, HTML target, page title) for every page to build."""
    output_dir = Path(output_dir)
    jobs: list[tuple[Path, Path, str]] = []
    for feature in scan(output_dir)["features"]:
        name = feature["name"]
        for doc in feature["documents"]:
            if doc["format"] == "md":
                page = _page(name, doc)
                jobs.append((output_dir / doc["path"], output_dir / page["href"], f"{page['label']} — {name}"))
        for review_type in REVIEW_TYPES:
            for run in review_runs(output_dir / name, review_type):
                sources = [*run.glob("summary.md"), *sorted(run.glob("enhanced-*.md")),
                           *sorted(run.glob("detailed/*.md"))]
                target = output_dir / name / "outputs" / "reviews" / review_type / run.name
                jobs += [(src, target / src.relative_to(run).with_suffix(".html"), f"Review — {name}")
                         for src in sources]
    return jobs


def site_manifest(output_dir: Path) -> dict:
    """The feature index, plus the page links the menu and dashboard use."""
    index = scan(output_dir)
    for feature in index["features"]:
        name = feature["name"]
        feature["pages"] = [_page(name, doc) for doc in feature["documents"]]
        for review_type, reviews in feature["reviews"].items():
            for entry in reviews["entries"]:
                entry["path"] = f"{name}/outputs/reviews/{review_type}/{entry['date']}/summary.html"
    return index
