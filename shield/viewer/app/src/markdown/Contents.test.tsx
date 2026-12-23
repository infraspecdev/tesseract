import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import type { Heading } from "./anchors";
import { Contents } from "./Contents";

const heading = (level: Heading["level"], text: string, id = text.toLowerCase()): Heading =>
  ({ level, text, id, aliases: [] });
const headings = [
  heading(1, "Title"), heading(2, "One"), heading(3, "Résumé"), heading(4, "Deep"), heading(2, "???", ""), heading(2, "Two"),
];
const tops: Record<string, number> = {};

function show(list = headings) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return new DOMRect(0, tops[this.id] ?? 0, 10, 10);
  });
  render(
    <MemoryRouter>
      <Contents path="a b.md" headings={list} />
      {list.map(({ id, text }) => <p key={text} id={id || undefined}>{text}</p>)}
    </MemoryRouter>,
  );
}
afterEach(() => void vi.restoreAllMocks());
const current = () => screen.getAllByRole("link").filter((a) => a.ariaCurrent ?? a.getAttribute("aria-current"))
  .map((a) => a.textContent);

it("shows contents for levels 2 and 3 and marks the section in view", () => {
  Object.assign(tops, { one: 200, résumé: 900, two: 2000 });
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 5000 });
  show();
  expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
    ["One", "/doc/a%20b.md#one"], ["Résumé", "/doc/a%20b.md#r%C3%A9sum%C3%A9"], ["Two", "/doc/a%20b.md#two"]]);
  expect(current()).toEqual([]);

  Object.assign(tops, { one: -500, résumé: 20, two: 700 });
  fireEvent.scroll(window);
  expect(current()).toEqual(["Résumé"]);
  Object.assign(tops, { one: 20, résumé: 700, two: 1400 });
  fireEvent.scroll(window);
  expect(current()).toEqual(["One"]);
});

it("marks the last section at the end of the page, where it cannot reach the top", () => {
  Object.assign(tops, { one: -500, résumé: 20, two: 500 });
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: window.innerHeight + 300 });
  vi.stubGlobal("scrollY", 300);
  show();
  expect(current()).toEqual(["Two"]);
});

it("shows nothing when there are no sections", () => {
  show([heading(1, "Title")]);
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("opens and closes on a narrow screen, and closes after a choice", async () => {
  show();
  const button = screen.getByRole("button", { name: "Contents" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await userEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  await userEvent.click(screen.getByRole("link", { name: "Two" }));
  expect(button.getAttribute("aria-expanded")).toBe("false");
});
