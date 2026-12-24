import { expect, it } from "vitest";
import { headingAnchors } from "./anchors";
/* The answers of the old renderer, shield/scripts/render-markdown.py, which is deleted.
Commit b0db0f7 is the last that has it. To make them again, run this there, in the
project root:

uv run --no-project --with "markdown-it-py>=3,<4" --with "mdit-py-plugins>=0.4,<1" python - <<'EOF' > shield/viewer/app/src/markdown/__fixtures__/old-anchors.json
import json, runpy
old = runpy.run_path("shield/scripts/render-markdown.py")
source = """# Plain title
## §7 High-Level Design {#high-level-design}
## Repeat
### Repeat
## `code` and *emphasis*
## A & B / C
### Résumé 日本語
## ???
#### snake_case-name
## Trailing comment <!-- x -->
"""
tokens = old["_make_parser"]().parse(source)
print(json.dumps([
    {"level": int(heading.tag[1:]),
     "text": "".join(c.content for c in inline.children if c.type in ("text", "code_inline")),
     "id": heading.attrGet("id")}
    for heading, inline in zip(tokens, tokens[1:]) if heading.type == "heading_open"
], ensure_ascii=False, indent=2))
EOF
*/
import oldAnchors from "./__fixtures__/old-anchors.json";

const anchors = (...texts: string[]) =>
  headingAnchors(texts.map((text) => ({ level: 2, text }))).map(({ id, aliases }) => [id, ...aliases]);

it("matches the old anchors for headings without an explicit id", () => {
  const found = headingAnchors(oldAnchors);
  expect(found).toHaveLength(10);
  oldAnchors.forEach((old, i) => {
    if (old.text.includes("{#")) return;
    expect(found[i]).toEqual({ level: old.level, text: old.text.trim(), id: old.id ?? "", aliases: [] });
  });
});

it("uses {#id}, hides it, and keeps the old anchor as an alias", () => {
  const old = oldAnchors[1];
  expect(old.id).toBe("7-high-level-design-high-level-design");
  expect(headingAnchors([old])).toEqual(
    [{ level: 2, text: "§7 High-Level Design", id: "high-level-design", aliases: [old.id] }]);
});

it("does not take {#id} for an id when it is an example in code", () => {
  expect(headingAnchors([{ level: 2, text: "Use {#id}", endsInCode: true }])).toEqual(
    [{ level: 2, text: "Use {#id}", id: "use-id", aliases: [] }]);
});

it("never lets an alias take another heading's id", () => {
  // The first heading's old anchor is "a-b", which the second one owns.
  expect(anchors("A {#b}", "Other {#a-b}")).toEqual([["b"], ["a-b", "other-a-b"]]);
});

it("moves a generated id out of the way of an explicit one, wherever that is", () => {
  expect(anchors("Goals", "Aims {#goals}")).toEqual([["goals-1"], ["goals", "aims-goals"]]);
  // The second "Goals" keeps its old anchor, so links to it still work.
  expect(anchors("Goals", "Goals", "Aims {#goals}")).toEqual(
    [["goals-2"], ["goals-1"], ["goals", "aims-goals"]]);
});

it("gives the second of two equal explicit ids a suffix", () => {
  expect(anchors("One {#x}", "Two {#x}", "Three {#x-1}")).toEqual(
    [["x", "one-x"], ["x-2", "two-x"], ["x-1", "three-x-1"]]);
});

it("keeps every id and alias unique", () => {
  const all = anchors("A", "A", "A-1", "A 1", "x {#a}", "x {#a}", "x a", "x {#a-1}", "???", "???").flat()
    .filter(Boolean);
  expect(new Set(all).size).toBe(all.length);
});
