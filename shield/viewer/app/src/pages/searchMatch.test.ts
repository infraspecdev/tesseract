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

it("shows the start of a line where nothing is found", () => {
  expect(whole("plain text", "zz")).toBe("plain text");
  expect(whole("plain text", "  ")).toBe("plain text");
});
