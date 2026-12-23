#!/usr/bin/env python3
"""Emit manifest.js and copy static page assets into the Shield output dir.

manifest.js holds the feature index, built by scanning the folders (assigned to
window.SHIELD_MANIFEST), so pages can build nav/dashboard without a fetch()
(which browsers block over file://). The four static assets are copied from
shield/templates/ so the output dir is self-contained.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from site_pages import site_manifest  # noqa: E402

TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"
STATIC_ASSETS = ["shield.css", "shield-nav.js", "shield-dashboard.js", "index.html"]


def write_assets(output_dir: Path) -> None:
    (output_dir / "manifest.js").write_text(
        "window.SHIELD_MANIFEST = " + json.dumps(site_manifest(output_dir), indent=2) + ";\n"
    )
    for name in STATIC_ASSETS:
        shutil.copyfile(TEMPLATES_DIR / name, output_dir / name)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--output-dir", required=True, type=Path,
                    help="Shield output dir")
    args = ap.parse_args()
    if not args.output_dir.is_dir():
        print(f"write_shield_assets: not a dir: {args.output_dir}", file=sys.stderr)
        return 2
    write_assets(args.output_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main())
