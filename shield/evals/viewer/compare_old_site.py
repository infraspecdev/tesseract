"""Build the old HTML site from a copy of this repository, and list what it shows.

    uv run --no-project --with html5lib compare_old_site.py WORK_DIR

In WORK_DIR, which must not exist or be empty, it makes:
  old/        a copy of the repository, with the old site built in it
  viewer/     a second copy, for the viewer to show
  pages.json  what the old pages hold, read from their HTML

shield/viewer/app/e2e/compare.spec.ts checks the viewer against pages.json.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import unquote, urlsplit

import html5lib

REPO = Path(__file__).resolve().parents[3]
sys.dont_write_bytecode = True
sys.path.insert(0, str(REPO / "shield" / "scripts"))

from rerender_all import rerender_all  # noqa: E402
from shield_index import scan  # noqa: E402
from site_pages import render_jobs  # noqa: E402
from write_shield_assets import write_assets  # noqa: E402

PROJECTS = (".", "shield/examples/python-api")
DOCS = "docs/shield"

HEADINGS = {"h1", "h2", "h3", "h4"}
# The old site's name for an element, and the viewer's
SAME = {"s": "del"}
HIDDEN = {"script", "style", "template"}
# compare.spec.ts has the same list. Words on either side of one of these are apart.
BLOCKS = {"address", "article", "aside", "blockquote", "br", "dd", "details", "div", "dl", "dt",
          "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main",
          "nav", "ol", "p", "pre", "section", "summary", "table", "tbody", "td", "tfoot", "th",
          "thead", "tr", "ul"}


def copy_repository(target: Path) -> None:
    """The files in git and the ones not added yet, but nothing git ignores."""
    listed = subprocess.run(
        ["git", "-C", str(REPO), "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        check=True, capture_output=True, text=True).stdout
    for name in filter(None, listed.split("\0")):
        source, copy = REPO / name, target / name
        if source.is_file():  # not one that is deleted but still in git
            copy.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, copy)


def squash(text: str) -> str:
    return " ".join(text.split())


def is_element(node) -> bool:
    return isinstance(node.tag, str)  # a comment's tag is a function


def is_contents(node) -> bool:
    return node.tag == "nav" and node.get("class") == "toc"


def is_diagram(node) -> bool:
    return node.tag == "pre" and "mermaid" in node.get("class", "").split()


def text_of(node) -> str:
    """What the element says, without its own list of contents and its diagrams."""
    if not is_element(node) or node.tag in HIDDEN or is_contents(node):
        return ""
    if is_diagram(node):
        return " "
    if node.tag == "input" and node.get("type") == "checkbox":
        return "[x]" if "checked" in node.attrib else "[ ]"
    inner = (node.text or "") + "".join(text_of(child) + (child.tail or "") for child in node)
    return f" {inner} " if node.tag in BLOCKS else inner


def code_of(pre) -> str:
    """The text of a <pre> exactly as written, but for white space at its end."""
    def raw(node) -> str:
        if not is_element(node):
            return ""
        inner = (node.text or "") + "".join(raw(child) + (child.tail or "") for child in node)
        return "\n" if node.tag == "br" else inner
    return raw(pre).rstrip()


def parse(page: Path):
    return html5lib.parse(page.read_text(encoding="utf-8"), namespaceHTMLElements=False)


def ids_of(tree) -> set[str]:
    elements = [e for e in tree.iter() if is_element(e)]
    return {e.get("id") for e in elements if e.get("id")} \
        | {e.get("name") for e in elements if e.tag == "a" and e.get("name")}


class Site:
    """The built site of one project."""

    def __init__(self, repository: Path, project: str):
        self.project = (repository / project).resolve()
        self.docs = self.project / DOCS
        self.repository = repository.resolve()
        jobs = render_jobs(self.docs)
        rerender_all(self.docs)
        write_assets(self.docs)
        self.source_of = {html.resolve(): md.resolve() for md, html, _ in jobs}
        self.trees = {html: parse(html) for html in self.source_of}
        # Documents that are HTML themselves. The site linked to them as they are.
        self.originals = [self.docs / doc["path"] for feature in scan(self.docs)["features"]
                          for doc in feature["documents"] if doc["format"] == "html"]
        self.trees |= {html.resolve(): parse(html) for html in self.originals}

    def path(self, file: Path) -> str:
        """As the viewer names it. A file outside the project starts with ../"""
        return Path(os.path.relpath(file, self.project)).as_posix()

    def target(self, page: Path, href: str) -> dict:
        """Where a link on the page leads, and whether that worked.

        opens: the file was there. lands: so was the place in it that #hash names."""
        if urlsplit(href).scheme or href.startswith("//"):
            return {"kind": "external", "href": href}
        link, hash_ = re.fullmatch(r"([^?#]*)(?:\?[^#]*)?(?:#(.*))?", href, re.S).groups()
        hash_ = unquote(hash_ or "")
        file = (page.parent / unquote(link)).resolve() if link else page
        opens = file.is_file() and file.is_relative_to(self.repository)
        ids = ids_of(self.trees[file]) if file in self.trees else set()
        return {"kind": "page", "href": href, "path": self.path(self.source_of.get(file, file)),
                "hash": hash_, "opens": opens, "lands": opens and (not hash_ or hash_ in ids)}

    def page(self, html: Path) -> dict:
        body = self.trees[html].find("body")
        source = self.source_of.get(html)
        main = body.find(".//main") if source else body
        contents = [e for e in main.iter("nav") if is_contents(e)]
        in_contents = {id(e) for nav in contents for e in nav.iter()}
        elements = [e for e in main.iter() if is_element(e) and id(e) not in in_contents]
        links = [e for e in elements if e.tag == "a" and e.get("href") is not None]
        return {
            "source": self.path(source or html),
            "format": "md" if source else "html",
            "headings": [{"level": int(e.tag[1]), "text": squash(text_of(e)), "id": e.get("id") or ""}
                         for e in elements if e.tag in HEADINGS],
            "contents": [{"text": squash(text_of(a)), "id": unquote(a.get("href")[1:])}
                         for nav in contents for a in nav.iter("a")],
            "links": [{"text": squash(text_of(a)), **self.target(html, a.get("href"))} for a in links],
            "images": [{"alt": e.get("alt", ""), **self.target(html, e.get("src", ""))}
                       for e in elements if e.tag == "img"],
            "diagrams": sum(map(is_diagram, elements)),
            "shapes": Counter(SAME.get(e.tag, e.tag) for e in elements if not is_diagram(e)),
            "code": [code_of(e) for e in elements if e.tag == "pre" and not is_diagram(e)],
            "text": squash(text_of(main)),
        }

    def menu(self) -> list[dict]:
        """Everything the dashboard and the Features menu linked to."""
        written = (self.docs / "manifest.js").read_text(encoding="utf-8")
        manifest = json.loads(written.removeprefix("window.SHIELD_MANIFEST = ").rstrip().rstrip(";"))
        index = self.docs / "index.html"
        found = []
        for feature in manifest["features"]:
            links = [(page["label"], page["href"]) for page in feature["pages"]]
            links += [(f"{kind} review {entry['date']}", entry["path"])
                      for kind, reviews in feature["reviews"].items() for entry in reviews["entries"]]
            found += [{"text": f"{feature['name']}: {label}", **self.target(index, href)}
                      for label, href in links]
        return found


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    work = Path(sys.argv[1]).resolve()
    if work.is_dir() and any(work.iterdir()):
        print(f"compare_old_site: not empty: {work}", file=sys.stderr)
        return 2
    for copy in ("old", "viewer"):
        copy_repository(work / copy)
    corpora = []
    for project in PROJECTS:
        site = Site(work / "old", project)
        corpora.append({"project": project, "menu": site.menu(),
                        "pages": [site.page(html) for html in site.trees]})
    (work / "pages.json").write_text(json.dumps(corpora, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
