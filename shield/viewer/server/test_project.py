"""Finding the docs folder and the project root that owns it."""
import json

import pytest

from project import Project, locate


@pytest.fixture
def tmp(tmp_path):
    return tmp_path.resolve()


def _config(folder, **values):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / ".shield.json").write_text(json.dumps(values), encoding="utf-8")


def test_argument_wins(tmp):
    _config(tmp, output_dir="design")
    assert locate("x/docs", tmp).docs_dir == tmp / "x/docs"


def test_output_dir_from_shield_json_in_parent(tmp):
    _config(tmp, output_dir="design")
    cwd = tmp / "src/deep"
    cwd.mkdir(parents=True)

    project = locate(None, cwd)

    assert project.docs_dir == tmp / "design"
    assert project.root == tmp
    assert project.lld_dir == tmp / "docs/lld"


@pytest.mark.parametrize("git_is_file", [False, True])
def test_default_is_docs_shield_at_git_root(tmp, git_is_file):
    if git_is_file:  # a linked worktree
        (tmp / ".git").write_text("gitdir: elsewhere\n", encoding="utf-8")
    else:
        (tmp / ".git").mkdir()
    cwd = tmp / "src"
    cwd.mkdir()

    project = locate(None, cwd)

    assert project.docs_dir == tmp / "docs/shield"
    assert project.root == tmp


@pytest.mark.parametrize("text", ["{", "[]", '{"output_dir": 3}', '{"output_dir": ""}'])
def test_unusable_shield_json_is_treated_as_having_no_output_dir(tmp, text):
    (tmp / ".shield.json").write_text(text, encoding="utf-8")
    assert locate(None, tmp).docs_dir == tmp / "docs/shield"


def test_nested_project_uses_its_own_root(tmp):
    _config(tmp, output_dir="docs/shield")
    _config(tmp / "inner")
    (tmp / "inner/docs/shield").mkdir(parents=True)

    assert locate("inner/docs/shield", tmp).root == tmp / "inner"


def test_missing_folder_is_not_an_error(tmp):
    project = locate("nowhere/docs", tmp)

    assert project.docs_dir == tmp / "nowhere/docs"
    assert project.root == tmp / "nowhere/docs"


def test_contains_follows_links_before_deciding(tmp):
    project = Project(root=tmp, docs_dir=tmp / "docs/shield")
    project.docs_dir.mkdir(parents=True)
    (tmp / "secret.md").write_text("secret", encoding="utf-8")
    (project.docs_dir / "out.md").symlink_to(tmp / "secret.md")
    (project.docs_dir / "loop.md").symlink_to(project.docs_dir / "loop.md")

    assert project.contains(project.docs_dir / "a.md")
    assert project.contains(project.lld_dir / "a.md")
    assert not project.contains(project.docs_dir / "out.md")
    assert not project.contains(project.docs_dir / "../../secret.md")
    project.contains(project.docs_dir / "loop.md")  # does not raise


@pytest.mark.parametrize("target", ["../../elsewhere", "../.."])
def test_lld_link_leaving_the_root_is_treated_as_missing(tmp, target):
    project = Project(root=tmp / "repo", docs_dir=tmp / "repo/docs/shield")
    project.docs_dir.mkdir(parents=True)
    (tmp / "elsewhere").mkdir()
    (tmp / "elsewhere/secret.md").write_text("SECRET", encoding="utf-8")
    project.lld_dir.symlink_to(target, target_is_directory=True)

    assert not project.contains(project.lld_dir)
    assert not project.contains(project.lld_dir / "secret.md")
    assert not project.contains(tmp / "elsewhere/secret.md")
    assert project.contains(project.docs_dir / "a.md")


def test_lld_link_staying_inside_the_root_still_works(tmp):
    project = Project(root=tmp, docs_dir=tmp / "docs/shield")
    project.docs_dir.mkdir(parents=True)
    (tmp / "design").mkdir()
    project.lld_dir.symlink_to("../design", target_is_directory=True)

    assert project.contains(project.lld_dir / "a.md")
    assert project.contains(tmp / "design/a.md")


def test_file_returns_the_real_file_only_from_a_docs_folder(tmp):
    project = Project(root=tmp, docs_dir=tmp / "docs/shield")
    project.docs_dir.mkdir(parents=True)
    (project.docs_dir / "a.md").write_text("a", encoding="utf-8")
    (project.docs_dir / "link.md").symlink_to("a.md")
    (tmp / "secret.md").write_text("secret", encoding="utf-8")
    (project.docs_dir / "out.md").symlink_to(tmp / "secret.md")

    assert project.file(project.docs_dir / "link.md") == project.docs_dir / "a.md"
    assert project.file(project.docs_dir / "out.md") is None
    assert project.file(project.docs_dir / "missing.md") is None
    assert project.file(project.docs_dir) is None
    assert project.file(project.docs_dir / ("x" * 5000)) is None
