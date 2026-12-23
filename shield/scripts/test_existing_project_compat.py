"""An older project keeps working after an upgrade, and its files are untouched.

The python-api example is a real old project: numbered run folders, an
HTML-only plan and a version-1 manifest.json.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "shield/examples/python-api/docs/shield"
FEATURE = "input-validation-and-auth-20260320"
GENERATED = {"index.html", "manifest.js", "shield.css", "shield-nav.js", "shield-dashboard.js"}


def source_hashes(out: Path) -> dict[str, str]:
    """Every file the project owns: not generated assets, not outputs/."""
    return {
        p.relative_to(out).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in out.rglob("*")
        if p.is_file() and p.relative_to(out).as_posix() not in GENERATED
        and "outputs" not in p.relative_to(out).parts
    }


def test_old_project_works_and_sources_are_untouched(tmp_path):
    out = tmp_path / "docs" / "shield"
    shutil.copytree(EXAMPLE, out)
    backlog = tmp_path / "backlog.json"
    backlog.write_text(json.dumps({"schema_version": 1, "entries": [{
        "id": "5d777c54-e22b-4949-ab83-778d8eb28388", "order": 1, "kind": "task", "source": "user",
        "feature": FEATURE, "epic": "Auth", "text": "x"}]}))
    before = source_hashes(out)
    assert "manifest.json" in before

    subprocess.run([str(ROOT / "shield/scripts/render-output.sh"), str(out)], check=True, capture_output=True)
    view = subprocess.run(
        ["uv", "run", "--quiet", "--with", "jsonschema", str(ROOT / "shield/scripts/backlog_store.py"),
         "view", "--path", str(backlog), "--output-dir", str(out)],
        check=True, capture_output=True, text=True)

    assert source_hashes(out) == before
    assert "research –  prd –  plan –" in view.stdout  # found, unlike "not started"
    site = json.loads((out / "manifest.js").read_text().removeprefix("window.SHIELD_MANIFEST = ").rstrip().rstrip(";"))
    assert {"label": "Plan", "tag": "plan",
            "href": f"{FEATURE}/plan/1-input-validation-and-auth/plan.html"} in site["features"][0]["pages"]
    assert (out / FEATURE / "outputs/reviews/code/1-master/summary.html").is_file()
