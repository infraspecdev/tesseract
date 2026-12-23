"""Build the index the app uses. It is also the list of files the app may open.

The feature layout comes from shield_index.scan(). This module adds what only
the viewer needs: titles, steps, review runs, story counts and unrecognised
Markdown files.
"""
from __future__ import annotations

import json
import math
import os
import re
import sys
from collections.abc import Callable, Collection, Iterator
from datetime import datetime
from pathlib import Path

from project import Project

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

import shield_index  # noqa: E402

_TITLES = {"research": "Research", "prd": "PRD", "trd": "TRD",
           "architecture": "Architecture", "plan": "Plan", "plan_json": "Plan"}
# step -> the document kinds that complete it, preferred first
_DOCUMENT_STEPS = (("research", ("research",)), ("prd", ("prd",)),
                   ("trd", ("trd", "architecture")), ("plan", ("plan", "plan_json")))
_ACRONYMS = re.compile(r"\b(?:prd|trd|pm|lld|ai|sre|dx|api|ci|ui)\b", re.IGNORECASE)
_FINISHED = ("done", "completed")
_DATED_FEATURE = re.compile(r"^(.+)-(\d{8})$")
_DATED_RUN = re.compile(r"^(\d{4}-\d{2}-\d{2})(?:_(\d+))?$")
_NUMBERED_RUN = re.compile(r"^(\d+)-")
_VERDICT = re.compile(r"Verdict:[ \t*]*([^*\n]+)")
_VERDICT_LIMIT = 80


def _title(name: str) -> str:
    """A file or folder name as a title. Every title made from a name comes from here."""
    return _ACRONYMS.sub(lambda word: word[0].upper(), name)


def _ref(project: Project, path: Path, kind: str) -> dict:
    if kind == "lld":
        title = _title(path.stem.removeprefix("lld-"))
    else:
        title = _TITLES.get(kind) or _title(path.stem.replace("-", " "))
    return {"path": path.relative_to(project.root).as_posix(), "title": title,
            "kind": kind, "format": path.suffix[1:]}


def _markdown_files(is_inside: Callable[[Path], bool], folder: Path,
                    skipped: Collection[Path] = ()) -> Iterator[Path]:
    """Markdown under folder, without hidden entries, rendered output and the
    folders in skipped. is_inside comes from Project.container()."""
    for parent, dirs, files in os.walk(folder):
        dirs[:] = sorted(d for d in dirs if d != "outputs" and not d.startswith(".")
                         and Path(parent, d) not in skipped)
        for name in sorted(files):
            if name.endswith(".md") and not name.startswith("."):
                path = Path(parent, name)
                # os.path.isfile, not Path.is_file(): it is False for a file in a
                # folder that may be listed but not entered.
                if os.path.isfile(path) and is_inside(path):
                    yield path


def _design_docs(project: Project, is_inside: Callable[[Path], bool]) -> Iterator[Path]:
    # Checked before walking: a docs/lld link could lead anywhere on the disk.
    if is_inside(project.lld_dir):
        yield from _markdown_files(is_inside, project.lld_dir)


def _other(project: Project, is_inside: Callable[[Path], bool], folder: Path,
           listed: Collection[Path]) -> list[dict]:
    """Markdown that is under neither a listed folder nor docs/lld."""
    if folder.is_relative_to(project.lld_dir):
        return []
    skipped = {*listed, project.lld_dir}
    return [_ref(project, p, "other") for p in _markdown_files(is_inside, folder, skipped)]


def _read_text(project: Project, path: Path) -> str:
    """Empty if unreadable, so one bad file never takes down the index."""
    real = project.file(path)
    if real is None:
        return ""
    try:
        return real.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _read_json(project: Project, path: Path) -> object:
    try:
        return json.loads(_read_text(project, path))
    except (ValueError, RecursionError):
        return None


def _finite(text: str) -> float:
    number = float(text)
    if not math.isfinite(number):
        raise ValueError(f"{text} is not a number JSON allows")
    return number


def load_plan(text: str) -> tuple[dict | None, str | None]:
    """(plan, error). The one way to read a plan.json, so that the index counts only
    what the plan page can show. NaN and Infinity, also from a number that is too
    large, are refused: the browser cannot parse them."""
    try:
        plan = json.loads(text, parse_constant=_finite, parse_float=_finite)
    except json.JSONDecodeError as error:
        return None, (f"plan.json is not valid JSON: {error.msg} "
                      f"(line {error.lineno}, column {error.colno})")
    except (ValueError, RecursionError) as error:
        return None, f"plan.json could not be read: {error}"
    if not isinstance(plan, dict):
        return None, "plan.json does not hold a JSON object"
    return plan, None


def _title_and_start(folder_name: str) -> tuple[str, str | None]:
    title, started = folder_name, None
    if match := _DATED_FEATURE.match(folder_name):
        try:
            started = datetime.strptime(match[2], "%Y%m%d").date().isoformat()
            title = match[1]
        except ValueError:
            pass  # eight digits that are not a date stay in the title
    title = _title(title.replace("-", " "))
    return title[:1].upper() + title[1:], started


def _verdict(project: Project, run: Path) -> str | None:
    comments = _read_json(project, run / "review-comments.json")
    if isinstance(comments, dict) and isinstance(comments.get("verdict"), str):
        composite = comments.get("composite")
        if isinstance(composite, (int, float)):
            return f"{comments['verdict']}, {composite}"
        return comments["verdict"]
    if match := _VERDICT.search(_read_text(project, run / "summary.md")):
        return match[1].strip()[:_VERDICT_LIMIT].rstrip() or None
    return None


def _review_run(project: Project, is_inside: Callable[[Path], bool], run: Path) -> dict | None:
    """One run's files by role, or None if it has nothing to open."""
    files = list(_markdown_files(is_inside, run))
    if not files:
        return None
    summary = next((p for p in files if p == run / "summary.md"), None)
    enhanced = next((p for p in files
                     if p.parent == run and p.name.startswith("enhanced-")), None)
    reports = [p for p in files if p.parent == run / "detailed"]
    other = [p for p in files if p not in (summary, enhanced, *reports)]

    # Numbered runs from older projects carry a sequence number and no date.
    dated, numbered = _DATED_RUN.match(run.name), _NUMBERED_RUN.match(run.name)
    number = int(dated[2] or 1) if dated else int(numbered[1]) if numbered else 1
    return {
        "id": run.name,
        "date": dated[1] if dated else None,
        "run": number,
        "verdict": _verdict(project, run),
        "summary": _ref(project, summary, "review") if summary else None,
        "enhanced": _ref(project, enhanced, "review") if enhanced else None,
        "reports": [_ref(project, p, "review") for p in reports],
        "other": [_ref(project, p, "other") for p in other],
    }


def _stories(project: Project, plan: Path) -> dict | None:
    """Story counts, or None if the file does not hold a list of epics."""
    data, _ = load_plan(_read_text(project, plan))
    epics = data.get("epics") if data else None
    if not isinstance(epics, list):
        return None
    statuses = [
        story.get("status")
        for epic in epics if isinstance(epic, dict) and isinstance(epic.get("stories"), list)
        for story in epic["stories"] if isinstance(story, dict)
    ]
    return {
        "total": len(statuses),
        "finished": sum(s in _FINISHED for s in statuses),
        "inReview": statuses.count("in-review"),
        "inProgress": statuses.count("in-progress"),
        "blocked": statuses.count("blocked"),
    }


def _steps(documents: list[dict], stories: dict | None, has_code_review: bool) -> list[dict]:
    by_kind = {d["kind"]: d["path"] for d in documents}
    steps = []
    for name, kinds in _DOCUMENT_STEPS:
        path = next((by_kind[k] for k in kinds if k in by_kind), None)
        steps.append({"name": name, "state": "done" if path else "none", "path": path})

    counts = stories or {"total": 0, "finished": 0, "inReview": 0, "inProgress": 0}
    if counts["total"] and counts["finished"] == counts["total"]:
        build_state = "done"
    elif counts["finished"] or counts["inReview"] or counts["inProgress"] or has_code_review:
        build_state = "started"
    else:
        build_state = "none"
    return [*steps, {"name": "build", "state": build_state, "path": None}]


def _feature(project: Project, is_inside: Callable[[Path], bool], scanned: dict) -> dict:
    folder = project.docs_dir / scanned["name"]
    title, started = _title_and_start(folder.name)
    documents = [_ref(project, path, d["kind"]) for d in scanned["documents"]
                 if is_inside(path := project.docs_dir / d["path"])]

    reviews, run_folders = {}, []
    for review_type in shield_index.REVIEW_TYPES:
        runs = shield_index.review_runs(folder, review_type)
        run_folders += runs
        reviews[review_type] = [
            review for run in reversed(runs) if (review := _review_run(project, is_inside, run))]

    listed = {d["path"] for d in documents}
    other = [ref for ref in _other(project, is_inside, folder, run_folders)
             if ref["path"] not in listed]

    plan = next((d for d in documents if d["kind"] == "plan_json"), None)
    stories = _stories(project, project.root / plan["path"]) if plan else None
    return {
        "id": folder.name,
        "title": title,
        "started": started,
        "steps": _steps(documents, stories, bool(reviews["code"])),
        "documents": documents,
        "other": other,
        "reviews": reviews,
        "stories": stories,
    }


def build(project: Project) -> dict:
    """The whole index, JSON-ready, read fresh from disk."""
    is_inside = project.container()
    scanned = shield_index.scan(project.docs_dir)["features"]
    features = sorted(
        (_feature(project, is_inside, f) for f in scanned
         if is_inside(project.docs_dir / f["name"])),
        key=lambda f: f["id"])
    # Stable, so ties stay in id order. Undated features sort as "", so last.
    features.sort(key=lambda f: f["started"] or "", reverse=True)

    feature_folders = [project.docs_dir / f["id"] for f in features]
    return {
        "docsDir": project.docs_dir.relative_to(project.root).as_posix(),
        "features": features,
        "designDocs": [_ref(project, p, "lld") for p in _design_docs(project, is_inside)],
        "other": _other(project, is_inside, project.docs_dir, feature_folders),
    }


def document_paths(index: dict) -> dict[str, dict]:
    """Every DocRef in the index, keyed by path. This is the allow-list."""
    found: dict[str, dict] = {}

    def visit(node: object) -> None:
        if isinstance(node, dict):
            # Steps have a path too, but no kind: they point at a DocRef.
            if "path" in node and "kind" in node:
                found[node["path"]] = node
            else:
                for value in node.values():
                    visit(value)
        elif isinstance(node, list):
            for value in node:
                visit(value)

    visit(index)
    return found
