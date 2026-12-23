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


def _matches(project: Project, index: dict, needle: str) -> Iterator[list[dict]]:
    """Every matching line, one list for each document that has any."""
    features = {path: feature["id"] for feature in index["features"]
                for path in catalog.document_paths(feature)}
    for path, ref in catalog.document_paths(index).items():
        if ref["format"] != "md":
            continue
        matches = [
            {"path": path, "title": ref["title"], "feature": features.get(path),
             "line": number, "text": line.strip()}
            for number, line in enumerate(_lines(project, path), start=1)
            if needle in line.casefold()]
        if matches:
            yield matches


def search(project: Project, index: dict, query: str, limit: int = 100) -> dict:
    """Lines containing query, ignoring case, in index order, at most five from a
    document. feature is the feature's id, or None for design docs and other files.
    more says, by path, how many further lines match in a document whose five are
    all in the results."""
    needle = query.strip().casefold()
    results: list[dict] = []
    more: dict[str, int] = {}
    if len(query.strip()) >= _MIN_QUERY:
        for matches in _matches(project, index, needle):
            shown = matches[:_PER_DOCUMENT]
            room = limit - len(results)
            results += shown[:room]
            if len(shown) > room:
                return {"results": results, "more": more, "truncated": True}
            if len(matches) > len(shown):
                more[shown[0]["path"]] = len(matches) - len(shown)
    return {"results": results, "more": more, "truncated": False}
