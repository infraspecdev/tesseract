"""Finding the docs folder and the project root that owns it."""
import json

import pytest

import catalog
import project as project_module
from project import Project, locate


@pytest.fixture
def tmp(tmp_path):
    return tmp_path.resolve()


@pytest.fixture(autouse=True)
def nothing_above_tmp(tmp, monkeypatch):
    """A real .git or .shield.json above the temp folder must not count."""
    real = project_module._nearest

    def nearest(start, name):
        found = real(start, name)
        return found if found and found.is_relative_to(tmp) else None

    monkeypatch.setattr(project_module, "_nearest", nearest)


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


@pytest.mark.parametrize("argument", [None, "docs/shield"])
def test_without_git_or_config_the_root_holds_docs(tmp, argument):
    project = locate(argument, tmp)

    assert project.docs_dir == tmp / "docs/shield"
    assert project.root == tmp


def test_without_git_or_config_another_folder_is_its_own_root(tmp):
    for name in ("notes", "docs/other", "shield"):
        assert locate(name, tmp).root == tmp / name


def test_without_git_or_config_design_docs_are_indexed(tmp):
    (tmp / "docs/lld").mkdir(parents=True)
    (tmp / "docs/lld/x.md").write_text("# X\n", encoding="utf-8")

    index = catalog.build(locate(None, tmp))

    assert [d["path"] for d in index["designDocs"]] == ["docs/lld/x.md"]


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


def test_container_looks_up_the_docs_folders_only_once(tmp, monkeypatch):
    project = Project(root=tmp, docs_dir=tmp / "docs/shield")
    project.docs_dir.mkdir(parents=True)
    looked_up = []
    real = project_module.os.path.realpath
    monkeypatch.setattr(project_module.os.path, "realpath",
                        lambda path: looked_up.append(path) or real(path))
    is_inside = project.container()
    looked_up.clear()

    assert is_inside(project.docs_dir / "a.md")
    assert looked_up == [project.docs_dir / "a.md"]


def test_container_refuses_what_a_folder_leads_to_once_it_is_swapped_for_a_link(tmp):
    project = Project(root=tmp / "repo", docs_dir=tmp / "repo/docs/shield")
    (project.docs_dir / "f").mkdir(parents=True)
    (project.docs_dir / "f/a.md").write_text("a", encoding="utf-8")
    (tmp / "elsewhere/f").mkdir(parents=True)
    (tmp / "elsewhere/f/a.md").write_text("SECRET", encoding="utf-8")
    path = project.docs_dir / "f/a.md"
    is_inside = project.container()
    assert is_inside(path)

    (project.docs_dir / "f").rename(tmp / "old-f")
    (project.docs_dir / "f").symlink_to(tmp / "elsewhere/f", target_is_directory=True)
    assert not is_inside(path)
    assert project.file(path) is None

    (project.docs_dir / "f").unlink()
    project.docs_dir.rmdir()
    project.docs_dir.symlink_to(tmp / "elsewhere", target_is_directory=True)
    assert not is_inside(path)
    assert project.file(path) is None
