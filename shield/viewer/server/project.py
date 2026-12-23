"""Find the docs folder to serve and the project that owns it."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

_CONFIG = ".shield.json"


@dataclass(frozen=True)
class Project:
    """Resolved absolute paths, so later containment checks compare like with like."""

    root: Path
    docs_dir: Path

    @property
    def lld_dir(self) -> Path:
        return self.root / "docs" / "lld"

    def contains(self, path: Path) -> bool:
        """True if path, with links followed, is inside a docs folder. Check this
        before reading or serving a file, so a link cannot expose anything else."""
        # realpath, not Path.resolve(): the latter raises on a link loop before 3.13.
        real = Path(os.path.realpath(path))
        return any(real.is_relative_to(os.path.realpath(folder))
                   for folder in (self.docs_dir, self.lld_dir))


def _nearest(start: Path, name: str) -> Path | None:
    """The closest folder at or above start that has an entry called name."""
    return next((d for d in (start, *start.parents) if (d / name).exists()), None)


def _git_root(start: Path) -> Path | None:
    """Looked up on disk, not by running git, so git need not be installed.
    .git is a file in linked worktrees and submodules."""
    return _nearest(start, ".git")


def _configured_docs_dir(cwd: Path) -> Path | None:
    """output_dir from the nearest .shield.json, relative to that file.
    A file we cannot use counts as not setting one."""
    folder = _nearest(cwd, _CONFIG)
    if folder is None:
        return None
    try:
        config = json.loads((folder / _CONFIG).read_text(encoding="utf-8"))
    except (OSError, ValueError, RecursionError):
        return None
    output_dir = config.get("output_dir") if isinstance(config, dict) else None
    return folder / output_dir if isinstance(output_dir, str) and output_dir else None


def locate(argument: str | None, cwd: Path) -> Project:
    """Neither folder has to exist yet."""
    cwd = cwd.resolve()
    if argument:
        docs_dir = cwd / argument
    else:
        docs_dir = _configured_docs_dir(cwd) or (_git_root(cwd) or cwd) / "docs" / "shield"
    docs_dir = docs_dir.resolve()
    root = _nearest(docs_dir, _CONFIG) or _git_root(docs_dir) or docs_dir
    return Project(root=root, docs_dir=docs_dir)
