"""An older project keeps working after an upgrade, and its files are untouched.

The python-api example is a real old project: numbered run folders, an
HTML-only plan and a version-1 manifest.json.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "shield/viewer/server"))

import catalog  # noqa: E402
from project import Project  # noqa: E402

EXAMPLE = ROOT / "shield/examples/python-api/docs/shield"
FEATURE = "input-validation-and-auth-20260320"


def file_hashes(out: Path) -> dict[str, str]:
    return {p.relative_to(out).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in out.rglob("*") if p.is_file()}


def test_example_holds_nothing_the_old_renderer_built():
    """What it built is not a source, and nothing can rebuild it."""
    assert sorted(p.name for p in EXAMPLE.iterdir()) == [FEATURE, "manifest.json"]


def test_old_project_works_and_its_files_are_untouched(tmp_path):
    root = tmp_path.resolve()
    out = root / "docs" / "shield"
    shutil.copytree(EXAMPLE, out)
    backlog = root / "backlog.json"
    backlog.write_text(json.dumps({"schema_version": 1, "entries": [{
        "id": "5d777c54-e22b-4949-ab83-778d8eb28388", "order": 1, "kind": "task", "source": "user",
        "feature": FEATURE, "epic": "Auth", "text": "x"}]}))
    before = file_hashes(out)

    index = catalog.build(Project(root=root, docs_dir=out))
    view = subprocess.run(
        ["uv", "run", "--quiet", "--with", "jsonschema", str(ROOT / "shield/scripts/backlog_store.py"),
         "view", "--path", str(backlog), "--output-dir", str(out)],
        check=True, capture_output=True, text=True)

    folder = f"docs/shield/{FEATURE}"
    [feature] = index["features"]
    assert feature["id"] == FEATURE
    assert [(d["kind"], d["path"]) for d in feature["documents"]] == [
        ("plan", f"{folder}/plan/1-input-validation-and-auth/plan.html")]
    assert {kind: [run["summary"]["path"] for run in runs] for kind, runs in feature["reviews"].items()} == {
        "prd": [],
        "plan": [f"{folder}/plan-review/1-input-validation-and-auth/summary.md"],
        "code": [f"{folder}/code-review/1-master/summary.md"],
    }
    assert "research –  prd –  plan –" in view.stdout  # found, unlike "not started"
    assert file_hashes(out) == before
