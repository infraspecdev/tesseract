"""Text search over the catalogued Markdown."""
import pytest

import catalog
from project import Project
from search import search


@pytest.fixture
def project(tmp_path):
    root = tmp_path.resolve()
    return Project(root=root, docs_dir=root / "docs/shield")


def _write(project, path, text):
    """path is relative to the project root."""
    target = project.root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")


def _search(project, query, **options):
    return search(project, catalog.build(project), query, **options)


def test_matches_are_case_insensitive_with_line_numbers(project):
    _write(project, "docs/shield/f/prd.md", "# Title\n\n  An Atomic write.\nnothing\nATOMIC\n")

    assert _search(project, "atomic") == {"truncated": False, "more": {}, "results": [
        {"path": "docs/shield/f/prd.md", "title": "PRD", "feature": "f",
         "line": 3, "text": "An Atomic write."},
        {"path": "docs/shield/f/prd.md", "title": "PRD", "feature": "f",
         "line": 5, "text": "ATOMIC"},
    ]}


def test_line_numbers_only_count_newlines(project):
    _write(project, "docs/shield/f/prd.md", "a\u2028b\fc\nneedle\n")

    assert [r["line"] for r in _search(project, "needle")["results"]] == [2]


def test_searches_features_design_docs_reviews_and_other(project):
    expected = {
        "docs/shield/f/prd.md": "f",
        "docs/shield/f/handoff.md": "f",
        "docs/shield/f/reviews/prd/2026-05-27/detailed/sre.md": "f",
        "docs/lld/store.md": None,
        "docs/shield/note.md": None,
    }
    for path in expected:
        _write(project, path, "needle\n")
    _write(project, "docs/shield/f/plan.json", '{"name": "needle"}')  # not Markdown
    _write(project, "docs/shield/f/.hidden.md", "needle\n")  # not catalogued

    results = _search(project, "needle")["results"]

    assert {r["path"]: r["feature"] for r in results} == expected
    assert len(results) == len(expected)


def test_at_most_five_matches_per_document(project):
    _write(project, "docs/shield/f/prd.md", "needle\n" * 9)
    _write(project, "docs/shield/f/trd.md", "needle\n")

    result = _search(project, "needle")

    assert [r["line"] for r in result["results"]] == [1, 2, 3, 4, 5, 1]
    assert result["truncated"] is False


@pytest.mark.parametrize("matching,more", [(5, None), (6, 1), (40, 35)])
def test_more_counts_the_matching_lines_after_five(project, matching, more):
    _write(project, "docs/shield/f/prd.md", "needle needle\nother\n" * matching)

    result = _search(project, "needle")

    assert len(result["results"]) == 5
    assert result["more"] == ({"docs/shield/f/prd.md": more} if more else {})


def test_more_is_counted_for_each_document(project):
    _write(project, "docs/shield/f/prd.md", "needle\n" * 13)
    _write(project, "docs/shield/f/trd.md", "needle\n" * 2)
    _write(project, "docs/shield/note.md", "needle\n" * 7)

    assert _search(project, "needle")["more"] == {
        "docs/shield/f/prd.md": 8, "docs/shield/note.md": 2}


@pytest.mark.parametrize("limit,truncated,more", [
    # The limit cuts the first document: what it has after its five is not said.
    (4, True, {}),
    # All five of the first document are in, so what it has more is known.
    (5, True, {"docs/shield/f/prd.md": 3}),
    (7, True, {"docs/shield/f/prd.md": 3}),
    (10, False, {"docs/shield/f/prd.md": 3, "docs/shield/f/trd.md": 1}),
])
def test_more_when_truncated(project, limit, truncated, more):
    _write(project, "docs/shield/f/prd.md", "needle\n" * 8)
    _write(project, "docs/shield/f/trd.md", "needle\n" * 6)

    result = _search(project, "needle", limit=limit)

    assert (len(result["results"]), result["truncated"], result["more"]) == (limit, truncated, more)


@pytest.mark.parametrize("limit,count,truncated", [(2, 2, True), (3, 3, False)])
def test_limit_sets_truncated(project, limit, count, truncated):
    _write(project, "docs/shield/f/prd.md", "needle\n" * 3)

    result = _search(project, "needle", limit=limit)

    assert (len(result["results"]), result["truncated"]) == (count, truncated)


@pytest.mark.parametrize("query", ["", "a", " a ", "   "])
def test_short_query_returns_nothing(project, query):
    _write(project, "docs/shield/f/prd.md", "a  a   a\n")

    assert _search(project, query) == {"results": [], "more": {}, "truncated": False}


def test_index_entry_that_now_links_outside_is_not_searched(project):
    _write(project, "docs/shield/f/prd.md", "needle\n")
    _write(project, "secret.md", "needle SECRET\n")
    index = catalog.build(project)
    (project.docs_dir / "f/prd.md").unlink()
    (project.docs_dir / "f/prd.md").symlink_to(project.root / "secret.md")

    assert search(project, index, "needle")["results"] == []
