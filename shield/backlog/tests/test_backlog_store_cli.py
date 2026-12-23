"""CLI tests: backlog_store.py reads features from the folders, not manifest.json."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

from shield_backlog import capture, read_backlog
from shield_backlog.triggers import lazy_sweep

CLI = Path(__file__).resolve().parents[2] / "scripts" / "backlog_store.py"


def cli(*args) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(CLI), *map(str, args)], capture_output=True, text=True)


@pytest.fixture
def world(tmp_path):
    """One backlog entry for `auth`, and a stale manifest that lists no features."""
    backlog = tmp_path / "backlog.json"
    backlog.write_text(json.dumps({"schema_version": 1, "entries": []}))
    out = tmp_path / "docs" / "shield"
    (out / "auth").mkdir(parents=True)
    (out / "manifest.json").write_text(json.dumps({"schema_version": "2.1", "features": []}))
    capture("rotate tokens", feature="auth", epic="Session management", source="user", path=backlog)
    return {"backlog": backlog, "out": out, "root": tmp_path}


def test_view_badges_come_from_folders_not_manifest(world):
    (world["out"] / "auth" / "prd.md").write_text("# PRD\n")
    res = cli("view", "--path", world["backlog"], "--output-dir", world["out"])
    assert res.returncode == 0, res.stderr
    assert "research –  prd ✓  plan –" in res.stdout


def test_manifest_flag_still_works_with_deprecation_note(world):
    (world["out"] / "auth" / "prd.md").write_text("# PRD\n")
    res = cli("view", "--path", world["backlog"], "--manifest", world["out"] / "manifest.json")
    assert res.returncode == 0, res.stderr
    assert "prd ✓" in res.stdout
    assert "--manifest is deprecated; use --output-dir" in res.stderr


def test_output_dir_wins_over_manifest_flag(world):
    (world["out"] / "auth" / "prd.md").write_text("# PRD\n")
    res = cli("view", "--path", world["backlog"], "--output-dir", world["out"],
              "--manifest", world["root"] / "elsewhere" / "manifest.json")
    assert "prd ✓" in res.stdout


def test_view_in_new_project_does_not_crash(world):
    res = cli("view", "--path", world["backlog"], "--output-dir", world["root"] / "missing")
    assert res.returncode == 0, res.stderr
    assert "not started" in res.stdout


def test_sweep_sees_a_plan_the_manifest_missed(world):
    # Uses the function, not the CLI, because the CLI always logs removals to the repo.
    (world["out"] / "auth" / "plan.json").write_text(json.dumps({
        "version": "1.5", "project": "x", "name": "auth",
        "epics": [{"id": "EPIC-1", "name": "Session management", "stories": []}],
    }))
    log = world["root"] / "removed.log"
    removed = lazy_sweep(backlog_path=world["backlog"], output_dir=world["out"],
                         shield_json_path=world["root"] / ".shield.json", removed_log_path=log)
    assert len(removed) == 1
    assert read_backlog(world["backlog"])["entries"] == []
    assert log.exists()


def test_feature_with_only_an_original_html_plan_is_started_and_keeps_its_entries(world):
    outputs = world["out"] / "auth" / "outputs"
    outputs.mkdir()
    (outputs / "plan.html").write_text("<h1>Session management</h1>")
    before = world["backlog"].read_text()
    [entry] = read_backlog(world["backlog"])["entries"]

    view = cli("view", "--sweep", "--path", world["backlog"], "--output-dir", world["out"])
    pruned = cli("eager-prune", entry["id"], "--path", world["backlog"], "--output-dir", world["out"])

    assert (view.returncode, pruned.returncode) == (0, 0), view.stderr + pruned.stderr
    assert "research –  prd –  plan –" in view.stdout  # as for other HTML-only plans
    assert "has no plan.json" in pruned.stderr
    assert lazy_sweep(backlog_path=world["backlog"], output_dir=world["out"],
                      shield_json_path=world["root"] / "none.json") == []
    assert world["backlog"].read_text() == before


def test_feature_with_only_generated_pages_is_not_started(world):
    outputs = world["out"] / "auth" / "outputs"
    outputs.mkdir()
    (outputs / "plan.html").write_text('<body data-shield-root="../../">')
    view = cli("view", "--path", world["backlog"], "--output-dir", world["out"])
    assert "not started" in view.stdout
