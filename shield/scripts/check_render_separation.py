#!/usr/bin/env python3
"""Fail if a skill, command, agent or hook renders HTML or maintains an index.

Skills write Markdown and JSON. Shield builds no HTML: /shield serve shows the
files as they are. Features are found by scanning the folders (shield_index.py). A line that must mention
HTML paths, such as reading an older project's HTML plan, can opt out with
`render-check: allow`. Gitignore patterns (`**/...`) are always fine.

Usage: python3 shield/scripts/check_render_separation.py [--root .]
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

SCANNED = ("commands", "skills", "agents", "hooks")
EXEMPT = {"shield/commands/migrate.md"}  # copies an older project's HTML plans
ALLOW = "render-check: allow"
GITIGNORE_PATTERN = re.compile(r"\s*\*\*/\S+\s*")
PATTERN = re.compile(
    r"render-markdown|render-output|rerender_all|write_shield_assets|templates/shell\.html|\.shell\.html"
    r"|shield-(?:nav|dashboard)\.js|(?<![\w.-])manifest\.(?:json|js)\b|\{manifest\}|manifest-schema"
    r"|\b\w+_html\b|outputs/[^\s`]*\.html"
    r"|\b(?:index|prd|trd|plan|plan-architecture|summary|enhanced-\w+)\.html\b"
)


def find_violations(root: Path) -> list[tuple[str, int, str]]:
    """(path relative to root, line number, matched text) for each violating line."""
    found = []
    for folder in SCANNED:
        for path in sorted((root / "shield" / folder).rglob("*")):
            rel = path.relative_to(root).as_posix()
            if path.suffix not in {".md", ".sh", ".py", ".json"} or rel in EXEMPT:
                continue
            for number, line in enumerate(path.read_text().splitlines(), 1):
                if ALLOW in line or GITIGNORE_PATTERN.fullmatch(line):
                    continue
                if m := PATTERN.search(line):
                    found.append((rel, number, m[0]))
    return found


def main() -> int:
    ap = argparse.ArgumentParser(description="Check that no skill, command, agent or hook renders HTML.")
    ap.add_argument("--root", type=Path, default=Path("."))
    violations = find_violations(ap.parse_args().root)
    for path, number, text in violations:
        print(f"{path}:{number}: {text}", file=sys.stderr)
    if violations:
        print(f"{len(violations)} line(s) render HTML or maintain an index. "
              "Write Markdown or JSON; /shield serve shows it.", file=sys.stderr)
        return 1
    print("Render separation clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
