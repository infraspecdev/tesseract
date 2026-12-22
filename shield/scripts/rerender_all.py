#!/usr/bin/env python3
"""Re-render every Shield source markdown into the shared shell.

Renders every Markdown document and review that shield_index finds to its
outputs/ HTML via render-markdown.sh + templates/shell.html. Idempotent — safe
to re-run.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from site_pages import render_jobs  # noqa: E402

SHELL = SCRIPT_DIR.parent / "templates" / "shell.html"
RENDER_SH = SCRIPT_DIR / "render-markdown.sh"


def _render(md: Path, out: Path, title: str, output_dir: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [str(RENDER_SH), "--md", str(md), "--shell", str(SHELL),
         "--out", str(out), "--assets-root", str(output_dir), "--title", title],
        check=True,
    )


def rerender_all(output_dir: Path) -> int:
    jobs = render_jobs(output_dir)
    for md, out, title in jobs:
        _render(md, out, title, output_dir)
    print(f"rerender_all: rendered {len(jobs)} page(s)")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--output-dir", required=True, type=Path)
    args = ap.parse_args()
    if not args.output_dir.is_dir():
        print(f"rerender_all: not a dir: {args.output_dir}", file=sys.stderr)
        return 2
    return rerender_all(args.output_dir)


if __name__ == "__main__":
    sys.exit(main())
