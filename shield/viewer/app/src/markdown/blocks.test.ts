import { expect, it } from "vitest";
import { keepKeys, type Block } from "./blocks";

const blocks = (...sources: string[]): Block[] =>
  sources.map((source) => ({ tag: source.startsWith("#") ? "h2" : "p", source }));
const first = (...sources: string[]) => keepKeys(undefined, blocks(...sources));
/** The new blocks, each with the text of the old block whose key it has. */
const pairs = (old: string[], now: string[]) => {
  const before = first(...old);
  return keepKeys(before, blocks(...now)).blocks.map(({ key, source }) =>
    [source, before.blocks.find((block) => block.key === key)?.source]);
};

it("keeps the keys of blocks that only move", () => {
  expect(pairs(["a", "b"], ["new", "x", "a", "b"])).toEqual(
    [["new", undefined], ["x", undefined], ["a", "a"], ["b", "b"]]);
  expect(pairs(["a", "b", "c"], ["b", "c"])).toEqual([["b", "b"], ["c", "c"]]);
});

it("keeps the key of a block whose text changes, also beside one that is added", () => {
  expect(pairs(["a", "b", "c"], ["a", "b2", "c"])).toEqual([["a", "a"], ["b2", "b"], ["c", "c"]]);
  expect(pairs(["a", "b", "c", "d"], ["a", "b2", "c", "new", "d"])).toEqual(
    [["a", "a"], ["b2", "b"], ["c", "c"], ["new", undefined], ["d", "d"]]);
});

it("does not confuse blocks with the same text when others like them are added", () => {
  expect(pairs(["#1", "-", "#2", "-", "#3"], ["#0", "-", "#1", "-", "#2", "-", "#3"])).toEqual(
    [["#0", undefined], ["-", undefined], ["#1", "#1"], ["-", "-"], ["#2", "#2"], ["-", "-"], ["#3", "#3"]]);
  // Edits in two places, with the reader between them.
  expect(pairs(["#1", "-", "a", "-", "b"], ["#0", "-", "#1", "-", "a", "-", "b", "c"]).slice(2, 7)).toEqual(
    [["#1", "#1"], ["-", "-"], ["a", "a"], ["-", "-"], ["b", "b"]]);
});

it("never gives a key to another kind of block, or to two blocks", () => {
  expect(pairs(["a"], ["#a"])).toEqual([["#a", undefined]]);
  const once = first("a", "a", "b");
  const twice = keepKeys(once, blocks("a", "c", "a", "a", "d", "b", "b"));
  const thrice = keepKeys(twice, blocks("b", "a", "e", "a"));
  for (const { blocks: found } of [once, twice, thrice]) {
    expect(new Set(found.map(({ key }) => key)).size).toBe(found.length);
  }
});
