"""Tests for shield_index.scan — feature discovery from the folders on disk."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

from shield_index import scan  # noqa: E402


def tree(root: Path, *relpaths: str) -> None:
    for rel in relpaths:
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("x\n")


def feat(root: Path) -> dict:
    return scan(root)["features"][0]


def test_flat_layout(tmp_path):
    tree(tmp_path, "f/research.md", "f/prd.md", "f/trd.md", "f/plan.md", "f/plan.json",
         "f/plan-architecture.md", "f/lld-store.md", "f/reviews/plan/2026-05-21/summary.md")
    f = feat(tmp_path)
    assert f["name"] == "f"
    assert f["artifacts"] == {"research": True, "prd": True, "trd": True,
                              "plan_json": True, "plan_md": True, "plan_arch_md": True}
    assert {"kind": "lld", "path": "f/lld-store.md", "format": "md"} in f["documents"]
    assert f["reviews"]["plan"] == {"latest": "2026-05-21", "count": 1, "entries": [
        {"date": "2026-05-21", "path": "f/reviews/plan/2026-05-21/summary.md"}]}
    assert f["reviews"]["code"] == {"count": 0, "entries": []}


def test_older_layout_read_in_place_highest_run_wins(tmp_path):
    tree(tmp_path, "f/research/1-a/findings.md", "f/prd/2-x/prd.md", "f/prd/10-x/prd.md",
         "f/plan/1-a/plan.html", "f/plan/1-a/architecture.html")
    paths = {d["kind"]: (d["path"], d["format"]) for d in feat(tmp_path)["documents"]}
    assert paths == {"research": ("f/research/1-a/findings.md", "md"),
                     "prd": ("f/prd/10-x/prd.md", "md"),
                     "plan": ("f/plan/1-a/plan.html", "html"),
                     "architecture": ("f/plan/1-a/architecture.html", "html")}


def test_html_only_plan_is_not_a_markdown_artifact(tmp_path):
    tree(tmp_path, "f/plan/1-a/plan.html")
    assert feat(tmp_path)["artifacts"]["plan_md"] is False


def test_flat_file_beats_older_run(tmp_path):
    tree(tmp_path, "f/prd.md", "f/prd/3-x/prd.md")
    assert [d["path"] for d in feat(tmp_path)["documents"]] == ["f/prd.md"]


def test_older_and_dated_reviews_are_all_listed(tmp_path):
    tree(tmp_path, "f/plan-review/2-a/summary.md", "f/plan-review/10-a/summary.md",
         "f/code-review/1-main/summary.md", "f/prd-review/1-a/summary.md",
         "f/reviews/plan/2026-05-27_2/summary.md", "f/reviews/plan/2026-05-27_10/summary.md",
         "f/reviews/plan/2026-05-27/summary.md")
    r = feat(tmp_path)["reviews"]
    assert [e["date"] for e in r["plan"]["entries"]] == [
        "2-a", "10-a", "2026-05-27", "2026-05-27_2", "2026-05-27_10"]
    assert r["plan"]["latest"] == "2026-05-27_10"
    assert r["code"]["count"] == r["prd"]["count"] == 1


def test_review_without_summary_is_skipped(tmp_path):
    tree(tmp_path, "f/prd.md", "f/reviews/code/2026-01-01/detailed/sre.md")
    assert feat(tmp_path)["reviews"]["code"]["count"] == 0


def test_migrated_html_in_outputs_is_listed_beside_a_source(tmp_path):
    tree(tmp_path, "f/plan.json", "f/outputs/plan.html")
    assert {"kind": "plan", "path": "f/outputs/plan.html", "format": "html"} in feat(tmp_path)["documents"]


def test_rendered_html_is_not_listed_beside_its_markdown(tmp_path):
    tree(tmp_path, "f/plan.md", "f/outputs/plan.html")
    assert [d["path"] for d in feat(tmp_path)["documents"]] == ["f/plan.md"]


def test_non_features_are_skipped(tmp_path):
    (tmp_path / "empty").mkdir()
    tree(tmp_path, "outputs/plan.html", ".hidden/prd.md", "notes.md")
    assert scan(tmp_path)["features"] == []


GENERATED = '<html><body data-shield-root="../../">old</body></html>'


def test_original_html_in_outputs_makes_a_feature(tmp_path):
    # scripts/migrate_outputs.py leaves a feature like this if HTML was all it had.
    tree(tmp_path, "f/outputs/plan.html", "f/outputs/prd.html")
    (tmp_path / "f/outputs/prd.html").write_text(GENERATED)
    os.utime(tmp_path / "f/outputs/plan.html", (1_700_000_000, 1_700_000_000))

    f = feat(tmp_path)

    assert f["documents"] == [{"kind": "plan", "path": "f/outputs/plan.html", "format": "html"}]
    assert not any(f["artifacts"].values())
    assert f["updated"] == "2023-11-14T22:13:20+00:00"


def test_generated_pages_alone_do_not_make_a_feature(tmp_path):
    # outputs/ is gitignored, so pages built on another branch survive a switch.
    tree(tmp_path, "f/outputs/plan.html", "f/outputs/trd.html", "f/outputs/other.html", "f/note.txt")
    for name in ("plan", "trd"):
        (tmp_path / f"f/outputs/{name}.html").write_text(GENERATED)
    assert scan(tmp_path)["features"] == []


def test_feature_left_by_migrate_outputs_is_listed(tmp_path):
    from migrate_outputs import apply_moves, plan_moves
    tree(tmp_path, "f/plan/1-a/plan.html", "f/plan/1-a/architecture.html")
    moves, _ = plan_moves(tmp_path / "f")
    apply_moves(moves)
    assert [(d["kind"], d["path"]) for d in feat(tmp_path)["documents"]] == [
        ("plan", "f/outputs/plan.html"), ("architecture", "f/outputs/plan-architecture.html")]


def test_missing_output_dir_is_empty(tmp_path):
    assert scan(tmp_path / "nope") == {"schema_version": "2.1", "features": []}


def test_updated_ignores_rendered_output(tmp_path):
    tree(tmp_path, "f/prd.md", "f/outputs/prd.html")
    os.utime(tmp_path / "f/prd.md", (1_700_000_000, 1_700_000_000))
    assert feat(tmp_path)["updated"] == "2023-11-14T22:13:20+00:00"


def test_existing_manifest_is_ignored(tmp_path):
    tree(tmp_path, "f/prd.md")
    (tmp_path / "manifest.json").write_text("{ not json")
    assert [f["name"] for f in scan(tmp_path)["features"]] == ["f"]


def test_review_only_folder_is_a_feature(tmp_path):
    tree(tmp_path, "f/reviews/code/2026-01-01/summary.md")
    assert feat(tmp_path)["reviews"]["code"]["latest"] == "2026-01-01"


def test_cli_prints_the_scan_as_json(tmp_path):
    tree(tmp_path, "f/prd.md")
    res = subprocess.run(
        [sys.executable, str(SCRIPT_DIR / "shield_index.py"), "--output-dir", str(tmp_path)],
        capture_output=True, text=True, check=True,
    )
    assert json.loads(res.stdout) == scan(tmp_path)


def test_folder_with_only_detailed_reports_is_a_feature(tmp_path):
    tree(tmp_path, "f/reviews/code/2026-01-01/detailed/sre.md")
    assert feat(tmp_path)["reviews"]["code"] == {"count": 0, "entries": []}


def test_leftover_rendered_html_is_not_a_document(tmp_path):
    # outputs/ is gitignored, so pages rendered on another branch survive a switch.
    tree(tmp_path, "f/research.md", "f/outputs/plan.html")
    (tmp_path / "f/outputs/plan.html").write_text('<html><body data-shield-root="../../">old</body></html>')
    assert [d["kind"] for d in feat(tmp_path)["documents"]] == ["research"]


cannot_lock = pytest.mark.skipif(os.geteuid() == 0, reason="root can read anything")


@pytest.fixture
def lock():
    """Take permissions away, and give them back afterwards."""
    locked = []

    def change(path: Path, mode: int = 0) -> None:
        locked.append((path, path.stat().st_mode))
        path.chmod(mode)

    yield change
    for path, mode in reversed(locked):
        path.chmod(mode)


# 0o400 lists the names in a folder but not what they are.
@cannot_lock
@pytest.mark.parametrize("mode", [0, 0o400])
@pytest.mark.parametrize("folder", ["a", "a/reviews", "a/reviews/code", "a/reviews/code/2026-01-01",
                                    "a/prd", "a/prd/1-x", "a/outputs", "a/notes"])
def test_unreadable_folder_hides_only_what_is_in_it(tmp_path, lock, folder, mode):
    tree(tmp_path, "a/trd.md", "a/reviews/code/2026-01-01/summary.md", "a/prd/1-x/prd.md",
         "a/outputs/plan.html", "a/notes/n.md", "b/prd.md")
    lock(tmp_path / folder, mode)

    names = [f["name"] for f in scan(tmp_path)["features"]]

    assert names == (["b"] if folder == "a" else ["a", "b"])


@cannot_lock
def test_unreadable_files_do_not_stop_the_scan(tmp_path, lock):
    tree(tmp_path, "a/trd.md", "a/outputs/plan.html", "b/prd.md")
    lock(tmp_path / "a/trd.md")
    lock(tmp_path / "a/outputs/plan.html")  # it may be one Shield built, so it is left out

    a, b = scan(tmp_path)["features"]

    assert [d["kind"] for d in a["documents"]] == ["trd"]
    assert b["name"] == "b"


@cannot_lock
def test_unreadable_docs_folder_has_no_features(tmp_path, lock):
    tree(tmp_path, "docs/a/prd.md")
    lock(tmp_path / "docs")
    assert scan(tmp_path / "docs")["features"] == []


def _delete_when(monkeypatch, name, wanted, victim):
    """Delete victim just before os.<name> is first called for wanted."""
    real = getattr(os, name)
    waiting = [victim]

    def call(path, *args, **kwargs):
        if waiting and Path(path) == wanted:
            found = waiting.pop()
            shutil.rmtree(found) if found.is_dir() else found.unlink()
        return real(path, *args, **kwargs)

    monkeypatch.setattr(os, name, call)


@pytest.mark.parametrize("look", [1, 2])
def test_file_deleted_between_listing_and_stat_is_left_out(tmp_path, monkeypatch, look):
    """Whether it goes before the first look at it, or between that and the next."""
    tree(tmp_path, "a/prd.md", "a/notes.md", "b/prd.md")
    notes, looks, real = tmp_path / "a/notes.md", [], os.stat

    def stat(path, *args, **kwargs):
        if path in (notes, str(notes)):
            looks.append(path)
            if len(looks) == look:
                notes.unlink()
        return real(path, *args, **kwargs)

    monkeypatch.setattr(os, "stat", stat)

    assert [f["name"] for f in scan(tmp_path)["features"]] == ["a", "b"]
    assert looks


def test_folder_deleted_before_it_is_listed_is_left_out(tmp_path, monkeypatch):
    tree(tmp_path, "a/reviews/code/2026-01-01/summary.md", "a/prd.md", "b/prd.md")
    _delete_when(monkeypatch, "listdir", tmp_path / "a/reviews/code", tmp_path / "a/reviews")

    a, b = scan(tmp_path)["features"]

    assert a["reviews"]["code"]["count"] == 0


def test_feature_deleted_during_the_scan_is_left_out(tmp_path, monkeypatch):
    tree(tmp_path, "a/prd.md", "b/prd.md")
    _delete_when(monkeypatch, "walk", tmp_path / "a", tmp_path / "a")

    assert [f["name"] for f in scan(tmp_path)["features"]] == ["b"]
