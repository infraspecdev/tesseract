"""Find text in the catalogued Markdown."""
from __future__ import annotations

from collections.abc import Iterator

import catalog
from project import Project

_MIN_QUERY = 2
_PER_DOCUMENT = 5


def _lines(project: Project, path: str) -> list[str]:
    real = project.file(project.root / path)
    if real is None:
        return []
    try:
        # Split on newlines only, as the app's Markdown parser does;
        # splitlines() would also split on form feeds and U+2028.
        return real.read_text(encoding="utf-8", errors="replace").split("\n")
    except OSError:
        return []


def _matches(project: Project, index: dict, needle: str) -> Iterator[dict]:
    features = {path: feature["id"] for feature in index["features"]
                for path in catalog.document_paths(feature)}
    for path, ref in catalog.document_paths(index).items():
        if ref["format"] != "md":
            continue
        found = 0
        for number, line in enumerate(_lines(project, path), start=1):
            if needle in line.casefold():
                yield {"path": path, "title": ref["title"], "feature": features.get(path),
                       "line": number, "text": line.strip()}
                found += 1
                if found == _PER_DOCUMENT:
                    break


def search(project: Project, index: dict, query: str, limit: int = 100) -> dict:
    """Lines containing query, ignoring case, in index order. feature is the
    feature's id, or None for design docs and other files."""
    needle = query.strip().casefold()
    results: list[dict] = []
    if len(query.strip()) >= _MIN_QUERY:
        for match in _matches(project, index, needle):
            if len(results) == limit:
                return {"results": results, "truncated": True}
            results.append(match)
    return {"results": results, "truncated": False}
