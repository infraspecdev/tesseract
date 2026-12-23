"""Tests for check_render_separation — skills and commands must not render HTML."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

from check_render_separation import find_violations  # noqa: E402


def write(root: Path, rel: str, text: str) -> None:
    p = root / "shield" / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text + "\n")


@pytest.mark.parametrize("line", [
    "run render-markdown.sh",
    "write_shield_assets.py",
    "templates/shell.html",
    "`{plan_html}`",
    "  - review_summary_html",
    "update `{output_dir}/manifest.json`",
    "`{manifest}`",
    "regenerate index.html",
    "outputs/prd.html",
    "**/plan** then run render-markdown.sh",
    "write `prd.html` next to `prd.md`",
    "render summary.md to summary.html",
    "To view it in a browser, run `/shield render`.",
    "/shield:render docs",
    "run `/render` to view it",
    "/render",
    "**/render** builds the site",
    "Run /Render.",
    "/RENDER docs",
    "the `shield:render` skill",
    "Shield:Render",
    "/shield  render",
    "/Shield Render",
    "/SHIELD:RENDER",
    "/shield : render",
])
def test_flags_rendering_and_manifest_steps(tmp_path, line):
    write(tmp_path, "skills/general/x/SKILL.md", f"intro\n{line}")
    assert [(path, no) for path, no, _ in find_violations(tmp_path)] == [("shield/skills/general/x/SKILL.md", 2)]


@pytest.mark.parametrize("line", [
    ".release-please-manifest.json",
    "Kubernetes manifest",
    "render_trd_section.py",
    "validate_mermaid.py --fix",
    "View it with `/shield serve`",
    'resp["html_url"]',
    "read `{plan_html}` <!-- render-check: allow -->",
    "   **/docs/shield/index.html",  # .gitignore pattern in init.md
    "   **/docs/shield/manifest.js",
    "docs/render",
    "`docs/render/x.md`",
    "{output_dir}/render",
    "~/render",
    "../render",
    "/render-x",
    "/render/x",
    "/render.md",
    "/rendering",
    "/shield render-x",
    "docs/shield:render",
    "my-shield:render",
    "Shield renders nothing",
    "/shield serve renders it",
    "Shield: render nothing",
    "skills/render",
])
def test_allows_unrelated_lines(tmp_path, line):
    write(tmp_path, "skills/general/x/SKILL.md", line)
    assert find_violations(tmp_path) == []


def test_migrate_may_name_html_files(tmp_path):
    write(tmp_path, "commands/migrate.md", "copy it to `plan.html`")
    assert find_violations(tmp_path) == []


def test_render_command_is_checked_too(tmp_path):
    write(tmp_path, "commands/render.md", "write `prd.html`")
    assert find_violations(tmp_path) == [("shield/commands/render.md", 1, "prd.html")]


def test_only_the_render_command_may_name_itself(tmp_path):
    write(tmp_path, "commands/render.md", "`/shield serve` replaced `/shield render`")
    write(tmp_path, "commands/migrate.md", "Run /shield render")
    assert find_violations(tmp_path) == [("shield/commands/migrate.md", 1, "/shield render")]


@pytest.mark.parametrize("rel", ["commands/plan.md", "agents/a.md", "hooks/scripts/session-start.sh",
                                 "hooks/hooks.json", "hooks/scripts/render.py",
                                 "skills/general/x/templates.md"])
def test_scans_every_instruction_folder(tmp_path, rel):
    write(tmp_path, rel, "render-markdown.sh")
    assert len(find_violations(tmp_path)) == 1


def test_cli_exit_code_and_location(tmp_path):
    cmd = [sys.executable, str(SCRIPT_DIR / "check_render_separation.py"), "--root", str(tmp_path)]
    write(tmp_path, "commands/plan.md", "clean")
    assert subprocess.run(cmd, capture_output=True).returncode == 0
    write(tmp_path, "commands/plan.md", "regenerate index.html")
    res = subprocess.run(cmd, capture_output=True, text=True)
    assert res.returncode == 1
    assert "shield/commands/plan.md:1" in res.stderr
