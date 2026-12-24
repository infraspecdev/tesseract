#!/usr/bin/env python3
"""Fail if a skill, command, agent or hook renders HTML, maintains an index or
sends the user to /shield render.

Skills write Markdown and JSON. Shield builds no HTML: /shield serve shows the
files as they are. Features are found by scanning the folders (shield_index.py).
/shield render only points to /shield serve now, so only its own file names it, in
any of its forms: /shield render, /shield:render, shield:render or /render.

A line that must mention HTML paths, such as reading an older project's HTML
plan, can opt out with `render-check: allow`. Gitignore patterns (`**/...`) are
always fine.

Usage: python3 shield/scripts/check_render_separation.py [--root .]
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

SCANNED = ("commands", "skills", "agents", "hooks")
HTML_EXEMPT = {"shield/commands/migrate.md"}  # copies an older project's HTML plans
RENDER_COMMAND_FILE = "shield/commands/render.md"
ALLOW = "render-check: allow"
GITIGNORE_PATTERN = re.compile(r"\s*\*\*/\S+\s*")
HTML_PATTERN = re.compile(
    r"render-markdown|render-output|rerender_all|write_shield_assets|templates/shell\.html|\.shell\.html"
    r"|shield-(?:nav|dashboard)\.js|(?<![\w.-])manifest\.(?:json|js)\b|\{manifest\}|manifest-schema"
    r"|\b\w+_html\b|outputs/[^\s`]*\.html"
    r"|\b(?:index|prd|trd|plan|plan-architecture|summary|enhanced-\w+)\.html\b"
)
# Its three names: /shield render, shield:render and /render. A path that holds one of
# them, such as docs/render, /render-x or /render/x, is not the command.
RENDER_COMMAND = re.compile(
    r"(?<![\w.~/})\]$-])(?:/shield(?:\s*:\s*|\s+)render|shield:render|/render)\b(?![-/]|\.\w)",
    re.IGNORECASE)


def find_violations(root: Path) -> list[tuple[str, int, str]]:
    """(path relative to root, line number, matched text) for each violating line."""
    found = []
    for folder in SCANNED:
        for path in sorted((root / "shield" / folder).rglob("*")):
            rel = path.relative_to(root).as_posix()
            if path.suffix not in {".md", ".sh", ".py", ".json"}:
                continue
            patterns = [] if rel in HTML_EXEMPT else [HTML_PATTERN]
            if rel != RENDER_COMMAND_FILE:
                patterns.append(RENDER_COMMAND)
            for number, line in enumerate(path.read_text().splitlines(), 1):
                if ALLOW in line or GITIGNORE_PATTERN.fullmatch(line):
                    continue
                if m := next(filter(None, (p.search(line) for p in patterns)), None):
                    found.append((rel, number, m[0]))
    return found


def main() -> int:
    ap = argparse.ArgumentParser(description="Check that no skill, command, agent or hook renders HTML.")
    ap.add_argument("--root", type=Path, default=Path("."))
    violations = find_violations(ap.parse_args().root)
    for path, number, text in violations:
        print(f"{path}:{number}: {text}", file=sys.stderr)
    if violations:
        print(f"{len(violations)} line(s) render HTML, maintain an index or name /shield render. "
              "Write Markdown or JSON; /shield serve shows it.", file=sys.stderr)
        return 1
    print("Render separation clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
