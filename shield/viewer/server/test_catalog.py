"""The index the app reads, which is also the list of files it may open."""
import json
import os
import shutil
from pathlib import Path

import pytest

import catalog
from project import Project

EXAMPLE_DOCS = Path(__file__).resolve().parents[2] / "examples/python-api/docs"


@pytest.fixture
def project(tmp_path):
    root = tmp_path.resolve()
    return Project(root=root, docs_dir=root / "docs/shield")


def _write(project, path, text="# Doc\n"):
    """path is relative to the project root."""
    target = project.root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")


def _plan(*statuses):
    return json.dumps({"epics": [{"stories": [{"status": s} for s in statuses]}]})


def _only_feature(project):
    [feature] = catalog.build(project)["features"]
    return feature


def _states(feature):
    return {s["name"]: s["state"] for s in feature["steps"]}


def _paths(refs):
    return [r["path"] for r in refs]


def test_feature_title_and_start_date(project):
    _write(project, "docs/shield/backlog-20260527/prd.md")
    _write(project, "docs/shield/user-auth/prd.md")

    features = {f["id"]: (f["title"], f["started"]) for f in catalog.build(project)["features"]}

    assert features == {
        "backlog-20260527": ("Backlog", "2026-05-27"),
        "user-auth": ("User auth", None),
    }


@pytest.mark.parametrize("folder, title", [
    ("plan-trd-refactor-20260524", "Plan TRD refactor"),
    ("pm-restructure-v0-20260521", "PM restructure v0"),
    ("ai-ui-for-ci-and-api", "AI UI for CI and API"),
    ("Api-lld", "API LLD"),
    # Only whole words.
    ("apis-in-paint-20260101", "Apis in paint"),
    ("prds-again", "Prds again"),
])
def test_acronyms_in_a_feature_title_are_capitals(project, folder, title):
    _write(project, f"docs/shield/{folder}/prd.md")

    assert _only_feature(project)["title"] == title


def test_acronyms_in_file_titles_are_capitals(project):
    run = _review(project)
    for name in ("sre", "dx-engineer", "architect"):
        _write(project, f"{run}/detailed/{name}.md")
    _write(project, "docs/shield/f/lld-api-store.md")
    _write(project, "docs/shield/ai-agents-review.md", "# ai agents, as the author wrote it\n")
    _write(project, "docs/lld/pm.md")

    index = catalog.build(project)

    [feature] = index["features"]
    assert [r["title"] for r in feature["reviews"]["prd"][0]["reports"]] == [
        "architect", "DX engineer", "SRE"]
    assert [d["title"] for d in feature["documents"]] == ["API-store"]
    assert [d["title"] for d in index["other"]] == ["AI agents review"]
    assert [d["title"] for d in index["designDocs"]] == ["PM"]


def test_features_sort_newest_first_undated_last(project):
    for name in ["auth", "old-20260101", "b-new-20260601", "a-new-20260601"]:
        _write(project, f"docs/shield/{name}/prd.md")

    ids = [f["id"] for f in catalog.build(project)["features"]]

    assert ids == ["a-new-20260601", "b-new-20260601", "old-20260101", "auth"]


def test_steps_for_partial_feature(project):
    _write(project, "docs/shield/f/prd.md")
    _write(project, "docs/shield/f/plan.json", _plan("ready"))

    steps = _only_feature(project)["steps"]

    assert [(s["name"], s["state"], s["path"]) for s in steps] == [
        ("research", "none", None),
        ("prd", "done", "docs/shield/f/prd.md"),
        ("trd", "none", None),
        ("plan", "done", "docs/shield/f/plan.json"),
        ("build", "none", None),
    ]


def test_documents_have_titles_kinds_and_formats(project):
    for name in ["research.md", "prd.md", "trd.md", "plan.md", "lld-backlog-store.md"]:
        _write(project, f"docs/shield/f/{name}")
    _write(project, "docs/shield/f/plan.json", _plan())

    documents = _only_feature(project)["documents"]

    assert [(d["kind"], d["title"], d["format"]) for d in documents] == [
        ("research", "Research", "md"),
        ("prd", "PRD", "md"),
        ("trd", "TRD", "md"),
        ("plan", "Plan", "md"),
        ("plan_json", "Plan", "json"),
        ("lld", "backlog-store", "md"),
    ]


def test_architecture_counts_as_trd_only_without_trd(project):
    _write(project, "docs/shield/f/plan-architecture.md")
    trd = _only_feature(project)["steps"][2]
    assert (trd["state"], trd["path"]) == ("done", "docs/shield/f/plan-architecture.md")

    _write(project, "docs/shield/f/trd.md")
    trd = _only_feature(project)["steps"][2]
    assert trd["path"] == "docs/shield/f/trd.md"


@pytest.mark.parametrize("statuses,review,state", [
    (["done", "completed"], False, "done"), (["done", "ready"], False, "started"),
    (["in-review"], False, "started"), (["in-progress"], False, "started"),
    (["blocked", "ready"], False, "none"), ([], True, "started"), ([], False, "none")])
def test_build_state(project, statuses, review, state):
    _write(project, "docs/shield/f/plan.json", _plan(*statuses))
    if review:
        _write(project, "docs/shield/f/reviews/code/2026-05-27/summary.md")

    assert _states(_only_feature(project))["build"] == state


def test_story_counts(project):
    _write(project, "docs/shield/f/plan.json",
           _plan("done", "completed", "in-review", "in-progress", "ready"))

    assert _only_feature(project)["stories"] == {
        "total": 5, "finished": 2, "inReview": 1, "inProgress": 1, "blocked": 0}


@pytest.mark.parametrize("text", [
    "{", "[]", "{}", '{"epics": null}', '{"epics": [{"stories": [3]}]}',
    '{"epics": [3, {"stories": null}]}', "[" * 100_000])
def test_bad_plan_json_does_not_break_index(project, text):
    _write(project, "docs/shield/f/plan.json", text)

    stories = _only_feature(project)["stories"]

    assert stories is None or stories["total"] == 0


def test_status_of_the_wrong_type_still_counts_the_story(project):
    _write(project, "docs/shield/f/plan.json", _plan(["done"], None))

    stories = _only_feature(project)["stories"]

    assert (stories["total"], stories["finished"]) == (2, 0)


def _review(project, run="2026-05-27", kind="prd"):
    return f"docs/shield/f/reviews/{kind}/{run}"


@pytest.mark.parametrize("line,verdict", [
    ("## Verdict: **Ready — composite 3.49 (B+)** x", "Ready — composite 3.49 (B+)"),
    ("> **Verdict: Ready, pending one P0 doc-fix.** The", "Ready, pending one P0 doc-fix."),
    ("**Verdict:** Ready", "Ready"),
    ("Verdict: " + "a" * 100, "a" * 80),
    ("## Verdict\n\nText", None),
    ("Verdict:\nNext line", None),
    ("no verdict here", None)])
def test_verdict_from_summary(project, line, verdict):
    _write(project, f"{_review(project)}/summary.md", f"# Review\n\n{line}\n")

    assert _only_feature(project)["reviews"]["prd"][0]["verdict"] == verdict


@pytest.mark.parametrize("comments,verdict", [
    ('{"verdict": "Needs Work", "composite": 2.69}', "Needs Work, 2.69"),
    ('{"verdict": "Ready"}', "Ready"),
    ('{"composite": 2.69}', "From summary"),
    ("{", "From summary"),
    ("[]", "From summary")])
def test_verdict_prefers_review_comments_json(project, comments, verdict):
    _write(project, f"{_review(project)}/summary.md", "Verdict: From summary\n")
    _write(project, f"{_review(project)}/review-comments.json", comments)

    assert _only_feature(project)["reviews"]["prd"][0]["verdict"] == verdict


def test_reviews_newest_first_with_same_day_runs(project):
    for run in ["2026-05-27", "2026-05-27_2", "2026-05-20"]:
        _write(project, f"{_review(project, run)}/summary.md")

    runs = _only_feature(project)["reviews"]["prd"]

    assert [(r["id"], r["date"], r["run"]) for r in runs] == [
        ("2026-05-27_2", "2026-05-27", 2),
        ("2026-05-27", "2026-05-27", 1),
        ("2026-05-20", "2026-05-20", 1),
    ]


def test_review_run_files_are_sorted_into_roles(project):
    run = _review(project)
    for name in ["summary.md", "enhanced-prd.md", "source-prd.md",
                 "detailed/dx-engineer.md", "detailed/agile-coach.md", ".scratch.md"]:
        _write(project, f"{run}/{name}")

    feature = _only_feature(project)
    [review] = feature["reviews"]["prd"]

    assert review["summary"]["path"] == f"{run}/summary.md"
    assert review["enhanced"]["path"] == f"{run}/enhanced-prd.md"
    assert review["enhanced"]["title"] == "enhanced PRD"
    assert _paths(review["reports"]) == [
        f"{run}/detailed/agile-coach.md", f"{run}/detailed/dx-engineer.md"]
    assert _paths(review["other"]) == [f"{run}/source-prd.md"]
    assert feature["other"] == []
    assert feature["reviews"]["plan"] == feature["reviews"]["code"] == []


def test_review_run_without_summary_is_listed(project):
    _write(project, f"{_review(project)}/detailed/sre.md")

    [review] = _only_feature(project)["reviews"]["prd"]

    assert (review["summary"], review["enhanced"], review["verdict"]) == (None, None, None)
    assert len(review["reports"]) == 1


def test_unknown_markdown_is_other(project):
    _write(project, "docs/shield/f/prd.md")
    _write(project, "docs/shield/f/handoff.md")
    _write(project, "docs/shield/f/.framing-brief.md")
    _write(project, "docs/shield/f/outputs/stray.md")
    _write(project, "docs/shield/f/.hidden/note.md")
    _write(project, "docs/shield/note.md")

    index = catalog.build(project)

    assert _paths(index["features"][0]["other"]) == ["docs/shield/f/handoff.md"]
    assert index["features"][0]["other"][0]["title"] == "handoff"
    assert _paths(index["other"]) == ["docs/shield/note.md"]
    assert not any("framing" in p or "stray" in p or "hidden" in p
                   for p in catalog.document_paths(index))


def test_folder_with_only_unknown_markdown_is_listed_in_root_other(project):
    _write(project, "docs/shield/notes/meeting.md")

    index = catalog.build(project)

    assert index["features"] == []
    assert _paths(index["other"]) == ["docs/shield/notes/meeting.md"]


def test_design_docs_come_from_project_root(project):
    moved = Project(root=project.root, docs_dir=project.root / "elsewhere")
    _write(moved, "docs/lld/backlog-store.md")

    index = catalog.build(moved)

    assert index["docsDir"] == "elsewhere"
    assert index["designDocs"] == [{
        "path": "docs/lld/backlog-store.md", "title": "backlog-store",
        "kind": "lld", "format": "md"}]


def test_design_docs_are_not_listed_twice_when_docs_folder_holds_them(project):
    wide = Project(root=project.root, docs_dir=project.root / "docs")
    _write(wide, "docs/lld/store.md")

    index = catalog.build(wide)

    assert _paths(index["designDocs"]) == ["docs/lld/store.md"]
    assert index["other"] == []


def test_missing_docs_folder_gives_an_empty_index(project):
    assert catalog.build(project) == {
        "docsDir": "docs/shield", "features": [], "designDocs": [], "other": []}


def test_numbered_folders_and_html_only_plan(project):
    shutil.copytree(EXAMPLE_DOCS, project.root / "docs")

    feature = _only_feature(project)

    plan = feature["steps"][3]
    assert plan["state"] == "done"
    assert plan["path"].endswith("plan/1-input-validation-and-auth/plan.html")
    [run] = feature["reviews"]["code"]
    assert (run["id"], run["run"], run["date"]) == ("1-master", 1, None)
    assert run["summary"]["path"].endswith("code-review/1-master/summary.md")
    assert len(run["reports"]) == 2


def test_document_paths_covers_every_docref(project):
    expected = {
        "docs/shield/f/prd.md",
        "docs/shield/f/handoff.md",
        "docs/shield/f/reviews/prd/2026-05-27/summary.md",
        "docs/shield/f/reviews/prd/2026-05-27/enhanced-prd.md",
        "docs/shield/f/reviews/prd/2026-05-27/detailed/sre.md",
        "docs/shield/f/reviews/prd/2026-05-27/source-prd.md",
        "docs/shield/note.md",
        "docs/lld/store.md",
    }
    for path in expected:
        _write(project, path)

    paths = catalog.document_paths(catalog.build(project))

    assert set(paths) == expected
    assert all(ref["path"] == path for path, ref in paths.items())


def test_scan_output_is_unchanged(project):
    shutil.copytree(EXAMPLE_DOCS, project.root / "docs")

    def snapshot():
        return {p: (p.stat().st_mtime_ns, p.stat().st_size) for p in project.root.rglob("*")}

    before_files, before_scan = snapshot(), catalog.shield_index.scan(project.docs_dir)
    catalog.build(project)

    assert catalog.shield_index.scan(project.docs_dir) == before_scan
    assert snapshot() == before_files


def _link(project, path, target):
    """Make path (relative to the project root) a symlink to target."""
    link = project.root / path
    link.parent.mkdir(parents=True, exist_ok=True)
    link.symlink_to(target, target_is_directory=target.is_dir())


@pytest.fixture
def outside(tmp_path_factory):
    """A folder of secrets that is in neither docs folder."""
    folder = tmp_path_factory.mktemp("outside").resolve()
    (folder / "doc.md").write_text("Verdict: SECRET\n", encoding="utf-8")
    (folder / "plan.json").write_text(_plan("done", "done"), encoding="utf-8")
    (folder / "comments.json").write_text('{"verdict": "SECRET"}', encoding="utf-8")
    (folder / "feature").mkdir()
    (folder / "feature/prd.md").write_text("SECRET\n", encoding="utf-8")
    return folder


def test_links_leaving_the_docs_folders_are_left_out(project, outside):
    run = _review(project)
    _write(project, "docs/shield/f/prd.md")
    _write(project, f"{run}/detailed/sre.md")
    _link(project, "docs/shield/f/trd.md", outside / "doc.md")
    _link(project, "docs/shield/f/notes.md", outside / "doc.md")
    _link(project, "docs/shield/f/plan.json", outside / "plan.json")
    _link(project, f"{run}/summary.md", outside / "doc.md")
    _link(project, f"{run}/review-comments.json", outside / "comments.json")
    _link(project, "docs/shield/linked-feature", outside / "feature")
    _link(project, "docs/shield/root-note.md", outside / "doc.md")
    _link(project, "docs/lld/x.md", outside / "doc.md")

    index = catalog.build(project)

    assert set(catalog.document_paths(index)) == {
        "docs/shield/f/prd.md", f"{run}/detailed/sre.md"}
    [feature] = index["features"]
    assert _states(feature) == {
        "research": "none", "prd": "done", "trd": "none", "plan": "none", "build": "none"}
    assert feature["stories"] is None
    assert feature["reviews"]["prd"][0]["summary"] is None
    assert feature["reviews"]["prd"][0]["verdict"] is None
    assert "SECRET" not in json.dumps(index)


@pytest.mark.parametrize("name", ["summary.md", "review-comments.json"])
def test_verdict_is_not_read_through_a_link_leaving_the_docs(project, outside, name):
    """Each source on its own, so the other cannot hide a read."""
    run = _review(project)
    _write(project, f"{run}/detailed/sre.md")
    target = "doc.md" if name == "summary.md" else "comments.json"
    _link(project, f"{run}/{name}", outside / target)

    assert _only_feature(project)["reviews"]["prd"][0]["verdict"] is None


def test_links_staying_inside_the_docs_folders_still_work(project):
    _write(project, "docs/lld/store.md")
    _write(project, "docs/shield/shared/plan-source.json", _plan("done"))
    _write(project, "docs/shield/shared/verdict.md", "Verdict: Ready\n")
    _link(project, "docs/shield/f/trd.md", project.root / "docs/lld/store.md")
    _link(project, "docs/shield/f/plan.json",
          project.root / "docs/shield/shared/plan-source.json")
    _link(project, f"{_review(project)}/summary.md",
          project.root / "docs/shield/shared/verdict.md")

    feature = _only_feature(project)

    assert _paths(feature["documents"]) == ["docs/shield/f/trd.md", "docs/shield/f/plan.json"]
    assert feature["stories"]["finished"] == 1
    assert feature["reviews"]["prd"][0]["verdict"] == "Ready"


@pytest.mark.parametrize("target", ["../../elsewhere", "../.."])
def test_lld_link_leaving_the_root_lists_nothing(tmp_path, target):
    base = tmp_path.resolve()
    project = Project(root=base / "repo", docs_dir=base / "repo/docs/shield")
    _write(project, "docs/shield/f/prd.md")
    _write(project, "README.md")
    (base / "elsewhere").mkdir()
    (base / "elsewhere/secret.md").write_text("SECRET", encoding="utf-8")
    project.lld_dir.symlink_to(target, target_is_directory=True)

    index = catalog.build(project)

    assert index["designDocs"] == []
    assert set(catalog.document_paths(index)) == {"docs/shield/f/prd.md"}


def test_lld_link_staying_inside_the_root_is_listed(project):
    _write(project, "design/store.md")
    (project.root / "docs").mkdir()
    project.lld_dir.symlink_to("../design", target_is_directory=True)

    assert _paths(catalog.build(project)["designDocs"]) == ["docs/lld/store.md"]


def _work(monkeypatch, project, features):
    """(links followed, paths compared) in one build with this many features."""
    for number in range(features):
        for name in ("prd.md", "notes.md", "reviews/prd/2026-05-27/summary.md"):
            _write(project, f"docs/shield/f{number}/{name}")
    counts = {"realpath": 0, "is_relative_to": 0}

    def counted(name, real):
        def call(*args, **kwargs):
            counts[name] += 1
            return real(*args, **kwargs)
        return call

    with monkeypatch.context() as patch:
        patch.setattr(os.path, "realpath", counted("realpath", os.path.realpath))
        patch.setattr(Path, "is_relative_to", counted("is_relative_to", Path.is_relative_to))
        assert len(catalog.build(project)["features"]) == features
    return counts["realpath"], counts["is_relative_to"]


def test_work_grows_with_the_number_of_files_and_not_faster(monkeypatch, project):
    links, comparisons = zip(*(_work(monkeypatch, project, n) for n in (10, 20, 30)))

    assert links[2] - links[1] == links[1] - links[0]
    assert comparisons[2] - comparisons[1] == comparisons[1] - comparisons[0]


def test_listing_a_file_does_not_look_up_the_docs_folders_again(monkeypatch, project):
    _write(project, "docs/shield/f/prd.md")
    looked_up = []
    real = os.path.realpath

    def build_with(files):
        for number in range(files):
            _write(project, f"docs/shield/f/note-{number}.md")
        looked_up.clear()
        with monkeypatch.context() as patch:
            patch.setattr(os.path, "realpath",
                          lambda path, **options: looked_up.append(Path(path)) or real(path, **options))
            catalog.build(project)
        return looked_up.count(project.docs_dir), looked_up.count(project.root)

    assert build_with(5) == build_with(50)


def test_folder_swapped_for_a_link_during_a_build_is_not_read(monkeypatch, project, outside):
    """The docs folders are looked up once for a listing, but again for each read."""
    run = _review(project)
    _write(project, f"{run}/summary.md", "Verdict: Ready\n")
    _write(project, "docs/shield/f/plan.json", _plan("ready"))
    (outside / "summary.md").write_text("Verdict: SECRET\n", encoding="utf-8")
    real = catalog._review_run
    folder = project.root / "docs/shield/f"

    def swap_then_read(*args):
        folder.rename(project.root / "moved")
        (outside / "reviews/prd/2026-05-27").mkdir(parents=True)
        (outside / "summary.md").rename(outside / "reviews/prd/2026-05-27/summary.md")
        folder.symlink_to(outside, target_is_directory=True)
        return real(*args)

    monkeypatch.setattr(catalog, "_review_run", swap_then_read)

    index = catalog.build(project)

    assert "SECRET" not in json.dumps(index)
    assert index["features"][0]["stories"] is None
    assert index["features"][0]["reviews"]["prd"] == []


def test_docs_folder_swapped_for_a_link_during_a_build_is_not_read(monkeypatch, project, outside):
    """The files are listed first. Only then does the whole folder lead elsewhere."""
    run = _review(project)
    _write(project, f"{run}/summary.md", "Verdict: Ready\n")
    secret = outside / run.removeprefix("docs/shield/")
    secret.mkdir(parents=True)
    (secret / "summary.md").write_text("Verdict: SECRET\n", encoding="utf-8")
    real = catalog._verdict

    def swap_then_read(*args):
        project.docs_dir.rename(project.root / "moved")
        project.docs_dir.symlink_to(outside, target_is_directory=True)
        return real(*args)

    monkeypatch.setattr(catalog, "_verdict", swap_then_read)

    assert "SECRET" not in json.dumps(catalog.build(project))


@pytest.mark.parametrize("docs_dir", ["docs/lld", "docs/lld/team"])
def test_design_docs_are_not_other_files_when_they_are_what_is_served(project, docs_dir):
    served = Project(root=project.root, docs_dir=project.root / docs_dir)
    _write(served, "docs/lld/team/store.md")
    _write(served, "docs/lld/team/f/prd.md")
    _write(served, "docs/lld/team/f/notes.md")

    index = catalog.build(served)

    assert index["other"] == []
    assert [f["other"] for f in index["features"]] in ([], [[]])
    assert "docs/lld/team/store.md" in _paths(index["designDocs"])


@pytest.fixture
def lock():
    """Take permissions away, and give them back afterwards."""
    if os.geteuid() == 0:
        pytest.skip("root can read anything")
    locked = []

    def change(path, mode=0):
        locked.append((path, path.stat().st_mode))
        path.chmod(mode)

    yield change
    for path, mode in reversed(locked):
        path.chmod(mode)


# 0o400 lists the names in a folder but not what they are.
@pytest.mark.parametrize("mode", [0, 0o400])
@pytest.mark.parametrize("folder", [
    "docs/lld", "docs/shield/notes", "docs/shield/a", "docs/shield/a/notes",
    "docs/shield/a/reviews/prd/2026-05-27", "docs/shield/a/reviews/prd/2026-05-27/detailed"])
def test_unreadable_folder_hides_only_what_is_in_it(project, lock, folder, mode):
    paths = {"docs/lld/store.md", "docs/shield/notes/n.md", "docs/shield/a/prd.md",
             "docs/shield/a/notes/n.md", "docs/shield/a/reviews/prd/2026-05-27/summary.md",
             "docs/shield/a/reviews/prd/2026-05-27/detailed/sre.md", "docs/shield/b/prd.md"}
    for path in paths:
        _write(project, path)
    lock(project.root / folder, mode)

    listed = set(catalog.document_paths(catalog.build(project)))

    assert listed == {p for p in paths if not p.startswith(f"{folder}/")}


def test_unreadable_files_do_not_stop_the_index(project, lock):
    run = _review(project)
    _write(project, "docs/shield/f/plan.json", _plan("done"))
    _write(project, f"{run}/summary.md", "Verdict: Ready\n")
    _write(project, f"{run}/review-comments.json", '{"verdict": "Ready"}')
    for path in ("docs/shield/f/plan.json", f"{run}/summary.md", f"{run}/review-comments.json"):
        lock(project.root / path)

    feature = _only_feature(project)

    assert feature["stories"] is None
    assert feature["reviews"]["prd"][0]["verdict"] is None


def test_file_deleted_after_it_was_listed_does_not_stop_the_index(project, monkeypatch):
    _write(project, "docs/shield/f/plan.json", _plan("done"))
    _write(project, f"{_review(project)}/summary.md", "Verdict: Ready\n")
    real = catalog._read_text

    def delete_then_read(project, path):
        path.unlink(missing_ok=True)
        return real(project, path)

    monkeypatch.setattr(catalog, "_read_text", delete_then_read)

    feature = _only_feature(project)

    assert feature["stories"] is None
    assert feature["reviews"]["prd"][0]["verdict"] is None


def test_original_html_in_outputs_opens_and_generated_pages_do_not(project):
    _write(project, "docs/shield/old/outputs/plan.html", "<h1>Plan</h1>")
    _write(project, "docs/shield/built/outputs/plan.html", '<body data-shield-root="../../">')

    index = catalog.build(project)

    assert set(catalog.document_paths(index)) == {"docs/shield/old/outputs/plan.html"}
    assert _states(index["features"][0])["plan"] == "done"
