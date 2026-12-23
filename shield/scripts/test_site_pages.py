"""Tests for site_pages — which HTML page each indexed document becomes."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from site_pages import render_jobs, site_manifest  # noqa: E402


def tree(root: Path, *relpaths: str) -> None:
    for rel in relpaths:
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("x\n")


def targets(root: Path) -> set[str]:
    return {out.relative_to(root).as_posix() for _, out, _ in render_jobs(root)}


def test_flat_documents_render_with_their_titles(tmp_path):
    tree(tmp_path, "f/research.md", "f/prd.md", "f/trd.md", "f/plan.md", "f/plan-architecture.md",
         "f/lld-store.md", "f/plan.json")
    jobs = {(src.name, out.relative_to(tmp_path).as_posix(), title) for src, out, title in render_jobs(tmp_path)}
    assert jobs == {
        ("research.md", "f/outputs/research.html", "Research — f"),
        ("prd.md", "f/outputs/prd.html", "PRD — f"),
        ("trd.md", "f/outputs/trd.html", "TRD — f"),
        ("plan.md", "f/outputs/plan.html", "Plan — f"),
        ("plan-architecture.md", "f/outputs/plan-architecture.html", "Architecture — f"),
        ("lld-store.md", "f/outputs/lld-store.html", "LLD: store — f"),
    }


def test_flat_documents_are_linked_in_order(tmp_path):
    tree(tmp_path, "f/research.md", "f/prd.md", "f/trd.md", "f/plan.md", "f/plan-architecture.md",
         "f/plan.json", "f/lld-store.md")
    assert site_manifest(tmp_path)["features"][0]["pages"] == [
        {"label": "Research", "href": "f/outputs/research.html", "tag": "research"},
        {"label": "PRD", "href": "f/outputs/prd.html", "tag": "prd"},
        {"label": "TRD", "href": "f/outputs/trd.html", "tag": "trd"},
        {"label": "Plan", "href": "f/outputs/plan.html", "tag": "plan"},
        {"label": "Architecture", "href": "f/outputs/plan-architecture.html", "tag": "arch"},
        {"label": "Sidecar JSON", "href": "f/plan.json", "tag": "json"},
        {"label": "LLD: store", "href": "f/outputs/lld-store.html", "tag": "lld"},
    ]


def test_older_prd_renders_to_outputs(tmp_path):
    tree(tmp_path, "f/prd/2-x/prd.md")
    assert render_jobs(tmp_path) == [
        (tmp_path / "f/prd/2-x/prd.md", tmp_path / "f/outputs/prd.html", "PRD — f")]


def test_html_only_plan_is_linked_not_rendered(tmp_path):
    tree(tmp_path, "f/plan/1-a/plan.html")
    assert render_jobs(tmp_path) == []
    assert site_manifest(tmp_path)["features"][0]["pages"] == [
        {"label": "Plan", "href": "f/plan/1-a/plan.html", "tag": "plan"}]


def test_review_renders_summary_enhanced_and_detailed(tmp_path):
    run = "f/reviews/plan/2026-06-08"
    tree(tmp_path, f"{run}/summary.md", f"{run}/enhanced-plan.md", f"{run}/detailed/sre.md",
         f"{run}/source-plan.md", f"{run}/changes.md")
    assert targets(tmp_path) == {f"f/outputs/reviews/plan/2026-06-08/{n}" for n in
                                 ("summary.html", "enhanced-plan.html", "detailed/sre.html")}


def test_review_without_summary_still_renders_its_reports(tmp_path):
    tree(tmp_path, "f/prd.md", "f/reviews/code/2026-01-01/detailed/sre.md")
    assert "f/outputs/reviews/code/2026-01-01/detailed/sre.html" in targets(tmp_path)


def test_older_review_page_path(tmp_path):
    tree(tmp_path, "f/code-review/1-main/summary.md", "f/code-review/1-main/detailed/sre.md")
    assert targets(tmp_path) == {
        "f/outputs/reviews/code/1-main/summary.html",
        "f/outputs/reviews/code/1-main/detailed/sre.html"}
    entry = site_manifest(tmp_path)["features"][0]["reviews"]["code"]["entries"][0]
    assert entry == {"date": "1-main", "path": "f/outputs/reviews/code/1-main/summary.html"}
