import { expect, it } from "vitest";
import { excerpt } from "./searchMatch";

const marked = (text: string, query: string) =>
  excerpt(text, query).filter((part) => part.mark).map((part) => part.text);
const whole = (text: string, query: string) => excerpt(text, query).map((part) => part.text).join("");

it("marks every match, ignoring case", () => {
  expect(marked("Atomic writes are atomic. ATOMIC!", "atomic")).toEqual(["Atomic", "atomic", "ATOMIC"]);
  expect(whole("Atomic writes", "atomic")).toBe("Atomic writes");
});

it.each([
  // Folding these changes their length, which must not move the marks.
  ["İİİ then atomic", "atomic", ["atomic"]],
  ["İstanbul", "i̇s", ["İs"]],
  ["Straße STRASSE", "strasse", ["Straße", "STRASSE"]],
  ["ẞ and ß", "ss", ["ẞ", "ß"]],
  ["ΟΔΟΣ οδος", "οδος", ["ΟΔΟΣ", "οδος"]],
  ["a ﬁle", "file", ["ﬁle"]],
  ["😀 ab 😀", "ab", ["ab"]],
  // As Python's casefold: a dotless i is not an i.
  ["kapı", "pi", []],
  ["aaaa", "aa", ["aaaa"]],
  // Matches that overlap are marked whole.
  ["ababa", "aba", ["ababa"]],
  ["aaa", "aa", ["aaa"]],
  ["ababxaba", "aba", ["aba", "aba"]],
])("matches as the server does in %s for %s", (text, query, expected) => {
  expect(marked(text, query)).toEqual(expected);
  expect(whole(text, query)).toBe(text);
});

it("cuts a very long line to the part around the first match", () => {
  const text = `${"before ".repeat(100)}needle ${"after ".repeat(100)}`;
  const shown = whole(text, "needle");
  expect(marked(text, "needle")).toEqual(["needle"]);
  expect(shown.startsWith("…")).toBe(true);
  expect(shown.endsWith("…")).toBe(true);
  expect(shown.length).toBeLessThan(260);
  expect(shown.indexOf("needle")).toBeLessThan(80);
});

it("never cuts a character in half, and keeps a long match whole", () => {
  const emoji = "😀".repeat(200);
  expect(whole(`${emoji}x needle ${emoji}`, "needle").isWellFormed()).toBe(true);
  const long = "n".repeat(400);
  expect(marked(`start ${long} end`, long)).toEqual([long]);
});

const WORDS = ["revert", "it", "as", "a", "single", "commit", "churn", "so", "references"];
const sentence = (count: number) =>
  Array.from({ length: count }, (_, i) => WORDS[(i * 7) % WORDS.length]).join(" ");

it.each([0, 1, 2, 3, 4, 5, 6])("starts and ends a cut line between words (%i)", (shift) => {
  const text = `${"x".repeat(shift)} ${sentence(80)} needle ${sentence(80)}`;
  const shown = whole(text, "needle");
  expect(shown.startsWith("…")).toBe(true);
  expect(shown.endsWith("…")).toBe(true);
  for (const word of shown.slice(1, -1).split(" ")) expect([...WORDS, "needle"]).toContain(word);
  expect(marked(text, "needle")).toEqual(["needle"]);
});

it("shows more of what comes before a match near the end of a line", () => {
  const text = `${sentence(100)} needle end`;
  const shown = whole(text, "needle");
  expect(shown.endsWith(" needle end")).toBe(true);
  expect(shown.length).toBeGreaterThan(180);
  expect(shown.length).toBeLessThan(230);
});

it("cuts text without spaces where it has to", () => {
  const text = `${"漢".repeat(300)}needle${"字".repeat(300)}`;
  expect(whole(text, "needle")).toBe(`…${"漢".repeat(60)}needle${"字".repeat(134)}…`);
  const end = `${"漢".repeat(300)}needle`;
  expect(whole(end, "needle")).toBe(`…${"漢".repeat(194)}needle`);
});

it("shows the start of a line where nothing is found", () => {
  expect(whole("plain text", "zz")).toBe("plain text");
  expect(whole("plain text", "  ")).toBe("plain text");
});
