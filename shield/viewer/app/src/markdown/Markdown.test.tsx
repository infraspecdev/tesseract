import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import oldAnchors from "./__fixtures__/old-anchors.json";
import type { Heading } from "./anchors";
import { Markdown } from "./Markdown";

const mermaidLoaded = vi.hoisted(() => vi.fn());
vi.mock("mermaid", () => {
  mermaidLoaded();
  return { default: {} };
});

beforeEach(() => void vi.spyOn(console, "error").mockImplementation((...args) => {
  throw new Error(args.join(" ")); // React's warnings fail the test
}));

const PATH = "docs/shield/a/trd.md";
function show(text: string, onHeadings?: (headings: Heading[]) => void) {
  return render(<MemoryRouter><Markdown path={PATH} text={text} onHeadings={onHeadings} /></MemoryRouter>)
    .container;
}
const find = (root: HTMLElement, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

it("gives headings the ids that the old site gave them", () => {
  const onHeadings = vi.fn();
  const page = show([
    "# Plain title", "## §7 High-Level Design {#high-level-design}", "## Repeat", "### Repeat",
    "## `code` and *emphasis*", "## A & B / C", "### Résumé 日本語", "## ???", "#### snake_case-name",
    "## Trailing comment <!-- x -->", "##### Too deep",
  ].join("\n"), onHeadings);
  const headings = find(page, "h1, h2, h3, h4, h5");
  oldAnchors.forEach(({ id }, i) =>
    expect(headings[i].id).toBe(i === 1 ? "high-level-design" : id ?? ""));
  expect(headings[1].textContent).toBe("§7 High-Level Design");
  expect(headings[1].querySelector("span")!.id).toBe(oldAnchors[1].id);
  expect(headings[10].id).toBe("");
  expect(onHeadings).toHaveBeenCalledTimes(1);
  expect(onHeadings.mock.lastCall![0]).toHaveLength(10);
});

it("hides {#id} around formatting and comments, but not in code", () => {
  const page = show("## *A* `b` {#one} <!-- c -->\n\n## Use `{#two}`");
  expect(find(page, "h2").map((h) => [h.id, h.textContent])).toEqual(
    [["one", "A b"], ["use-two", "Use {#two}"]]);
});

it("keeps the ids of raw HTML apart from the ids of headings and of the app", () => {
  const page = show(
    '<h2 id="menu">Raw</h2>\n\n<a name="old"></a>\n\n<p id="x">1</p><p id="x">2</p>\n\n'
    + "## Raw\n\n## Mine {#user-content-menu}");
  const ids = find(page, "[id]").map((e) => e.id);
  expect(ids).toEqual(
    ["user-content-old", "user-content-x", "raw", "user-content-menu", "mine-user-content-menu"]);
  expect(find(page, "[name]")).toEqual([]);
});

it("renders tables, strikethrough, task lists and nested lists", () => {
  const page = show("| A | B |\n|---|--:|\n| 1 | 2 |\n\n~~old~~\n\n- [x] done\n- [ ] todo\n  - inner\n");
  // Focusable, so that a wide one can be scrolled with the keyboard.
  expect(screen.getByRole("table").parentElement).toHaveProperty("tabIndex", 0);
  expect(screen.getAllByRole("cell").map((c) => c.textContent)).toEqual(["1", "2"]);
  expect(find(page, "del")).toHaveLength(1);
  expect(screen.getAllByRole("checkbox").map((box) => (box as HTMLInputElement).checked)).toEqual([true, false]);
  expect(find(page, "li li")[0].textContent).toBe("inner");
});

it("renders footnotes whose links lead to each other", () => {
  const page = show("Text[^1]\n\n## Real\n\n[^1]: The note");
  const [ref] = find(page, "sup a");
  expect(ref.getAttribute("href")).toBe("/doc/docs/shield/a/trd.md#fn-1");
  expect(find(page, "#user-content-fn-1")).toHaveLength(1);
});

it("hides YAML front matter and HTML comments", () => {
  const page = show("---\ntitle: Secret\n---\n\n<!-- hidden -->\n\nShown <!-- also --> text\n");
  expect(page.textContent!.trim().replace(/\s+/g, " ")).toBe("Shown text");
});

it("removes script, event handlers, iframe, style, form and javascript: URLs from raw HTML", () => {
  const page = show(`
<script>alert(1)</script>
<style>body { display: none }</style>
<iframe src="https://evil.example"></iframe>
<object data="x"></object><embed src="x"><base href="https://evil.example"><meta http-equiv="refresh" content="0">
<link rel="stylesheet" href="https://evil.example/x.css">

<p onclick="alert(1)" style="position:fixed" class="menu" accesskey="a" tabindex="1">kept</p>

<form action="https://evil.example"><button formaction="javascript:alert(1)">go</button><input name="q"></form>

<a href="javascript:alert(1)">one</a> <a href="JaVa&#9;ScRiPt:alert(1)">two</a> <a href=" &#1;javascript:alert(1)">three</a>
[four](javascript:alert(1)) [five](data:text/html,x) [six](/etc/x)

<svg onload="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)"><text>svg</text></a></svg>
<math><mtext><img src=x onerror="alert(1)"></mtext></math>

<img src="x.png" srcset="https://evil.example/x.png 1x" onerror="alert(1)" alt="ok">
<picture><source srcset="https://evil.example/x.png"><img src="data:image/svg+xml,x" alt="gone"></picture>
<video src="https://evil.example"></video><table background="https://evil.example"><tr><td>cell</td></tr></table>
`);
  expect(find(page,
    "script, style, iframe, object, embed, base, meta, link, form, button, svg, math, picture, source, video"))
    .toEqual([]);
  expect(find(page, "a")).toEqual([]);
  expect(page.textContent).toContain("one two three\nfour five six");
  expect(page.textContent).not.toMatch(/alert|display|svg/);
  expect(find(page, "img").map((img) => img.getAttribute("src"))).toEqual(["/files/docs/shield/a/x.png"]);
  screen.getByText("gone");
  const names = new Set(find(page, "*").flatMap((e) => e.getAttributeNames()));
  expect([...names].filter((name) => !/^(data-line|class|role|aria-label|tabindex|src|alt|disabled|type)$/.test(name)))
    .toEqual([]);
  expect(screen.getByText("kept").getAttributeNames()).toEqual(["data-line"]);
  expect(page.innerHTML).not.toContain("evil.example");
});

it("keeps details/summary, br, sub, sup and kbd", () => {
  const page = show("<details open><summary>More</summary>\n\nInside **bold**\n\n</details>\n\n"
    + "a<br>b H<sub>2</sub>O x<sup>2</sup> <kbd>Esc</kbd>");
  for (const tag of ["details[open] summary", "details strong", "br", "sub", "sup", "kbd"]) {
    expect(find(page, tag), tag).toHaveLength(1);
  }
});

it("links to documents inside the app, and to other sites in a new tab", () => {
  show("[doc](prd.md#goals) [site](https://example.com) [mail](mailto:a@example.com) [shot](x.png) [up](../../../../x)");
  const link = (name: string) => screen.getByRole("link", { name });
  expect(link("doc").outerHTML).toBe('<a href="/doc/docs/shield/a/prd.md#goals" data-discover="true">doc</a>');
  for (const [name, href] of [["site", "https://example.com"], ["mail", "mailto:a@example.com"],
    ["shot", "/files/docs/shield/a/x.png"]]) {
    expect(link(name).getAttribute("href")).toBe(href);
    expect(link(name).getAttribute("target")).toBe("_blank");
    expect(link(name).getAttribute("rel")).toBe("noopener noreferrer");
  }
  expect(screen.queryByRole("link", { name: "up" })).toBeNull();
});

it("shows an image of the project, and only a link for one from another site", () => {
  const page = show("![Local](img/a.png) ![Remote](https://example.com/a.png) ![](https://example.com/b.png) "
    + "[![Badge](https://example.com/c.svg)](https://example.com/ci)");
  expect(find(page, "img").map((img) => img.getAttribute("src"))).toEqual(["/files/docs/shield/a/img/a.png"]);
  expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
    ["Remote", "https://example.com/a.png"],
    ["https://example.com/b.png", "https://example.com/b.png"],
    ["Badge", "https://example.com/ci"],
  ]);
});

it("shows the address of a blocked image that has no other text", () => {
  const long = `data:image/png;base64,${"A".repeat(500)}`;
  const page = show(`![](ftp://example.com/a.png)\n\n![](../../../../x.png)\n\n![](${long})\n\n![Named](ftp://example.com/b.png)`);
  expect(find(page, "img, a")).toEqual([]);
  expect(find(page, "p").map((p) => p.textContent)).toEqual(
    ["ftp://example.com/a.png", "../../../../x.png", `${long.slice(0, 100)}…`, "Named"]);
});

it("marks blocks with the line they start at", () => {
  const page = show("---\na: 1\n---\n# T\n\npara\nmore\n\n- one\n- two\n\n| A |\n|---|\n| 1 |\n\n```js\nx\n```\n");
  expect(find(page, "h1, p, li, tr, pre").map((e) => e.dataset.line)).toEqual(
    ["4", "6", "9", "10", "12", "14", "16"]);
});

it("does not load mermaid when there is no diagram", async () => {
  const page = show("```js\nflowchart LR\n```");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(find(page, "pre code")[0].textContent).toBe("flowchart LR\n");
  expect(mermaidLoaded).not.toHaveBeenCalled();
});

it("keeps the elements of a document when blocks of the same kind are added above them", () => {
  const show = (text: string) => <MemoryRouter><Markdown path="docs/a.md" text={text} /></MemoryRouter>;
  const { rerender } = render(show("# T\n\nfirst\n\n---\n\n```\ncode\n```\n\nlast\n"));
  const last = screen.getByText("last"), code = screen.getByText("code");
  // Taking an element out and putting it back would lose the reader's place too.
  const changes = new MutationObserver(() => {});
  changes.observe(document.body, { childList: true, subtree: true });
  rerender(show("# T\n\nnew\n\n---\n\n```\nnew code\n```\n\nfirst\n\n---\n\n```\ncode\n```\n\nlast, *changed*\n"));
  expect(screen.getByText("code")).toBe(code);
  expect(last.textContent).toBe("last, changed");
  const removed = changes.takeRecords().flatMap(({ removedNodes }) => [...removedNodes]);
  expect(removed.filter((node) => node instanceof Element)).toEqual([]);
});

it("strikes through only between two tildes, as the old site did", () => {
  const container = show("Takes ~5 min~ or ~~an hour~~.\n\nFrom ~1 to ~2 days.");
  expect(find(container, "del").map((one) => one.textContent)).toEqual(["an hour"]);
  expect(container.textContent).toContain("Takes ~5 min~ or an hour.");
  expect(container.textContent).toContain("From ~1 to ~2 days.");
});
