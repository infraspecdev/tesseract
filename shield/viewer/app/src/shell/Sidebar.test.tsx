import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, expect, it } from "vitest";
import { LiveProvider } from "../api/live";
import type { DocRef, Index } from "../api/types";
import { FakeEventSource, makeFeature, makeIndex, setTabHidden, useFakeEventSource } from "../test/fakes";
import { Sidebar } from "./Sidebar";

beforeEach(useFakeEventSource);

const note: DocRef = {
  path: "docs/shield/100% #1 é %2F.md", title: "100% #1 é", kind: "other", format: "md",
};
const design: DocRef = { path: "docs/lld/store.md", title: "store", kind: "lld", format: "md" };
const other = makeFeature({ id: "a #1 50%", title: "A #1 50%" });
const index = makeIndex({ features: [makeFeature(), other], designDocs: [design], other: [note] });

function Address() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}
function show(at = "/", shown: Index | undefined = index) {
  render(
    <MemoryRouter initialEntries={[at]}>
      <LiveProvider><Sidebar index={shown} /><Address /></LiveProvider>
    </MemoryRouter>,
  );
}
const address = () => screen.getByRole("status").textContent;
const link = (name: string) => screen.getByRole("link", { name });
const marked = () => screen.getAllByRole("link")
  .filter((item) => item.hasAttribute("aria-current"))
  .map((item) => [item.textContent, item.getAttribute("aria-current")]);

it("lists features, design docs and other files, and marks the current page with aria-current", async () => {
  show();
  expect(screen.getAllByRole("link").map((item) => item.textContent)).toEqual(
    ["All features", "Design docs", "Backlog", "A #1 50%", "100% #1 é"]);
  expect(marked()).toEqual([["All features", "page"]]);

  for (const name of ["Design docs", "Backlog", "A #1 50%", "100% #1 é"]) {
    await userEvent.click(link(name));
    expect(marked()).toEqual([[name, "page"]]);
  }
});

it.each([
  ["/feature/backlog-20260527/plan", "Backlog"],
  ["/doc/docs/shield/backlog-20260527/reviews/plan/2026-05-29/summary.md", "Backlog"],
  ["/doc/docs/shield/a%20%231%2050%25/prd.md", "A #1 50%"],
  ["/doc/docs/lld/store.md", "Design docs"],
])("marks the section that %s belongs to", (at, name) => {
  show(at);
  expect(marked()).toEqual([[name, "true"]]);
});

it("encodes names in links", () => {
  show();
  expect(link("A #1 50%").getAttribute("href")).toBe("/feature/a%20%231%2050%25");
  expect(link("100% #1 é").getAttribute("href")).toBe("/doc/docs/shield/100%25%20%231%20%C3%A9%20%252F.md");
});

it("hides Other files when there are none", () => {
  show("/", makeIndex());
  expect(screen.queryByText("Other files")).toBeNull();
  screen.getByText("Features");
});

it("goes to /search?q=… when the search form is submitted", async () => {
  show();
  const box = screen.getByRole("searchbox", { name: "Search docs" });
  await userEvent.type(box, "  {Enter}");
  expect(address()).toBe("/");
  await userEvent.type(box, "a & b #1{Enter}");
  expect(address()).toBe("/search?q=a%20%26%20b%20%231");
  expect(box).toHaveProperty("value", "a & b #1");

  await userEvent.click(link("All features"));
  expect(box).toHaveProperty("value", "");
});

it("opens and closes the menu, and closes it with Escape or by going to a page", async () => {
  show();
  const menu = screen.getByRole("button", { name: "Menu" });
  const isOpen = () => menu.getAttribute("aria-expanded");
  expect(isOpen()).toBe("false");
  await userEvent.click(menu);
  expect(isOpen()).toBe("true");
  await userEvent.tab();
  await userEvent.keyboard("{Escape}");
  expect(isOpen()).toBe("false");
  expect(document.activeElement).toBe(menu);

  await userEvent.click(menu);
  await userEvent.click(link("Backlog"));
  expect(isOpen()).toBe("false");
});

it("names the folder it watches, and claims to be live only when it is", () => {
  show("/", makeIndex({ docsDir: "design/docs" }));
  expect(screen.queryByText(/^Live/)).toBeNull();
  FakeEventSource.open[0].connect();
  screen.getByText("Live. Watching design/docs");
  FakeEventSource.open[0].fail();
  expect(screen.queryByText(/^Live/)).toBeNull();
  screen.getByText("Not live");
});

it("does not claim to be live before the docs have loaded", () => {
  render(<MemoryRouter><LiveProvider><Sidebar index={undefined} /></LiveProvider></MemoryRouter>);
  FakeEventSource.open[0].connect();
  screen.getByText("Connecting…");
  expect(screen.queryByText(/^Live/)).toBeNull();
});

it("says it is connecting, not live, when a hidden tab returns", () => {
  show();
  FakeEventSource.open[0].connect();
  setTabHidden(true);
  setTabHidden(false);
  screen.getByText("Connecting…");
  FakeEventSource.open[0].connect();
  screen.getByText("Live. Watching docs/shield");
});

it("does not show a bare dot when the docs folder is the project root", () => {
  show("/", makeIndex({ docsDir: "." }));
  FakeEventSource.open[0].connect();
  screen.getByText("Live. Watching the docs folder");
});

const searchBox = () => screen.getByRole<HTMLInputElement>("searchbox", { name: "Search docs" });
// Not by its role: a hidden button has no accessible name.
const menuButton = () => document.querySelector<HTMLButtonElement>(".menu-button")!;
const menuIsOpen = () => menuButton().getAttribute("aria-expanded") === "true";
/** As a wide screen's styles do. jsdom has none, so there the button always shows. */
const widen = () => {
  menuButton().style.display = "none";
};

it.each(["{Meta>}k{/Meta}", "{Control>}k{/Control}"])(
  "%s goes to the search box and selects its text, and Escape goes back", async (keys) => {
    show("/search?q=atomic");
    widen();
    link("Backlog").focus();
    await userEvent.keyboard(keys);
    expect(document.activeElement).toBe(searchBox());
    expect([searchBox().selectionStart, searchBox().selectionEnd]).toEqual([0, 6]);
    expect(menuIsOpen()).toBe(false);

    // Pressed again, it must not forget where the reader came from.
    await userEvent.keyboard(keys);
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(link("Backlog"));
    expect(searchBox().value).toBe("atomic");
  });

it("Escape leaves the search box when the reader came from no particular place", async () => {
  show();
  widen();
  await userEvent.keyboard("{Meta>}k{/Meta}");
  await userEvent.keyboard("{Escape}");
  expect(document.activeElement).toBe(document.body);
});

it("opens the menu on a narrow screen, and closes it again on Escape", async () => {
  show();
  await userEvent.keyboard("{Control>}k{/Control}");
  expect(menuIsOpen()).toBe(true);
  expect(document.activeElement).toBe(searchBox());
  await userEvent.keyboard("{Escape}");
  expect(menuIsOpen()).toBe(false);
  expect(document.activeElement).toBe(document.body);
});

it("leaves a menu open that the reader had opened", async () => {
  show();
  await userEvent.click(menuButton());
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.keyboard("{Escape}");
  expect(menuIsOpen()).toBe(true);
  expect(document.activeElement).toBe(menuButton());
});

it("treats Escape as before once the reader has moved on from the search box", async () => {
  show();
  await userEvent.keyboard("{Meta>}k{/Meta}");
  await userEvent.tab();
  await userEvent.keyboard("{Escape}");
  expect(menuIsOpen()).toBe(false);
  expect(document.activeElement).toBe(menuButton());
});

it.each(["input", "textarea", "select", "div"])("leaves Cmd+K alone while the reader types in a %s", (tag) => {
  show();
  const field = document.body.appendChild(document.createElement(tag));
  if (tag === "div") field.setAttribute("contenteditable", "true");
  field.tabIndex = 0;
  field.focus();
  expect(fireEvent.keyDown(field, { key: "k", metaKey: true })).toBe(true);
  expect(document.activeElement).toBe(field);
  expect(menuIsOpen()).toBe(false);
  field.remove();
});

it("takes Cmd+K from the browser, and names the shortcut without showing it", () => {
  show();
  expect(fireEvent.keyDown(document.body, { key: "K", metaKey: true })).toBe(false);
  expect(fireEvent.keyDown(document.body, { key: "k", ctrlKey: true, shiftKey: true })).toBe(true);
  expect(searchBox().getAttribute("aria-keyshortcuts")).toBe("Meta+K Control+K");
  expect(searchBox().title).toBe("Search docs (Cmd+K or Ctrl+K)");
});
