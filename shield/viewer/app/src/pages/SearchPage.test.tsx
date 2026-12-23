import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { LiveProvider } from "../api/live";
import type { SearchAnswer, SearchResult } from "../api/types";
import { Sidebar } from "../shell/Sidebar";
import { FakeEventSource, fakeFetch, makeIndex, useFakeEventSource } from "../test/fakes";
import { SearchPage } from "./SearchPage";

beforeEach(() => {
  useFakeEventSource();
  vi.stubGlobal("scrollTo", vi.fn());
});

const INDEX = makeIndex({
  designDocs: [{ path: "docs/lld/store.md", title: "store", kind: "lld", format: "md" }],
});
const result = (changes: Partial<SearchResult> = {}): SearchResult => ({
  path: "docs/shield/backlog-20260527/trd.md", title: "TRD", feature: "backlog-20260527", line: 7,
  text: "An atomic write", ...changes,
});
const answer = (
  results: SearchResult[] = [], truncated = false, more: Record<string, number> = {},
): SearchAnswer => ({ results, more, truncated });

let location: ReturnType<typeof useLocation>;
let navigate: ReturnType<typeof useNavigate>;
function Spy() {
  location = useLocation();
  navigate = useNavigate();
  return null;
}
const open = (address: string) => render(
  <MemoryRouter initialEntries={[address]}>
    <Spy />
    <LiveProvider>
      <Sidebar index={INDEX} />
      <main><SearchPage index={INDEX} /></main>
    </LiveProvider>
  </MemoryRouter>,
);
const status = () => screen.getByRole("status").textContent;
const settle = () => act(async () => {});
const box = () => screen.getByRole<HTMLInputElement>("searchbox", { name: "Search docs" });

it("groups results and marks the match without injecting HTML", async () => {
  fakeFetch(() => answer([
    result({ text: "A <b>bold</b> <img src=x onerror=alert(1)> <B>" }),
    result({ path: "docs/shield/gone-1/prd.md", title: "PRD", feature: "gone-1", text: "<b>" }),
    result({ path: "docs/lld/store.md", title: "store", feature: null, text: "<b>" }),
    result({ path: "docs/shield/note.md", title: "note", feature: null, text: "<b>" }),
  ]));
  open(`/search?q=${encodeURIComponent("<b>")}`);
  await settle();
  expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent))
    .toEqual(["Backlog", "gone-1", "Design docs", "Other files"]);
  const main = screen.getByRole("main");
  expect(main.querySelector("img, b")).toBeNull();
  expect([...main.querySelectorAll("mark")].map((mark) => mark.textContent))
    .toEqual(["<b>", "<B>", "<b>", "<b>", "<b>"]);
  expect(main.textContent).toContain("A <b>bold</b> <img src=x onerror=alert(1)> <B>");
  expect(status()).toBe("4 matches for “<b>”");
  expect(document.title).toBe("Search - Shield");
});

it("links a result to its line, and says when results are cut off or empty", async () => {
  fakeFetch((url) => url.endsWith("=atomic")
    ? answer([result({ path: "docs/shield/backlog-20260527/a #1.md", title: "a #1" })], true)
    : answer());
  open("/search?q=atomic");
  await settle();
  expect(screen.getByRole("link", { name: "a #1, line 7" }).getAttribute("href"))
    .toBe("/doc/docs/shield/backlog-20260527/a%20%231.md?line=7");
  screen.getByText("a #1.md");
  expect(status()).toBe("Showing the first 1 matches");

  act(() => void navigate("/search?q=nothing"));
  await settle();
  expect(status()).toBe("No matches for “nothing”");
  expect(screen.queryByRole("link", { name: /line 7/ })).toBeNull();
});

it("gives the true total, and links to the matches a document has more of", async () => {
  const trd = "docs/shield/backlog-20260527/trd.md", note = "docs/shield/a #1.md";
  fakeFetch(() => answer([
    result({ line: 1 }), result({ line: 2 }),
    result({ path: "docs/lld/store.md", title: "store", feature: null, line: 4 }),
    result({ path: note, title: "note", feature: null, line: 3 }),
  ], false, { [trd]: 8, [note]: 1 }));
  open("/search?q=atomic");
  await settle();
  expect(status()).toBe("13 matches for “atomic”");
  // After the document's last shown result, and nowhere else.
  const items = screen.getAllByRole("main")[0].querySelectorAll("li");
  expect([...items].map((item) => item.querySelector(".more")?.textContent)).toEqual([
    undefined, "8 more matches in this document", undefined, "1 more match in this document",
  ]);
  expect(screen.getByRole("link", { name: "8 more matches in this document" }).getAttribute("href"))
    .toBe(`/doc/${trd}`);
  expect(screen.getByRole("link", { name: "1 more match in this document" }).getAttribute("href"))
    .toBe("/doc/docs/shield/a%20%231.md");
});

it("keeps saying first 100 when truncated, and still links to further matches", async () => {
  const results = Array.from({ length: 100 }, (_, i) =>
    result({ path: `docs/shield/n${Math.floor(i / 5)}.md`, feature: null, line: i % 5 + 1 }));
  fakeFetch(() => answer(results, true, { "docs/shield/n0.md": 4 }));
  open("/search?q=atomic");
  await settle();
  expect(status()).toBe("Showing the first 100 matches");
  screen.getByRole("link", { name: "4 more matches in this document" });
});

it.each(["", "?q=", "?q=%20%20%20", "?q=a"])("shows a hint for %s", async (query) => {
  fakeFetch(() => answer());
  open(`/search${query}`);
  await settle();
  expect(status()).toBe("Type at least two characters in the search box.");
});

it("keeps the query in the address and the search box", async () => {
  const query = "a&b #c +d 100% é=?";
  const fetch = fakeFetch(() => answer());
  open("/search");
  await userEvent.type(box(), `${query}{Enter}`);
  expect(new URLSearchParams(location.search).get("q")).toBe(query);
  expect(box().value).toBe(query);
  expect(new URL(fetch.mock.calls.at(-1)![0], "http://x").searchParams.get("q")).toBe(query);
  expect(status()).toBe(`No matches for “${query}”`);

  await userEvent.clear(box());
  await userEvent.type(box(), "second{Enter}");
  act(() => void navigate(-1));
  await settle();
  expect(box().value).toBe(query);
  act(() => void navigate(1));
  await settle();
  expect(box().value).toBe("second");
});

it("never shows the answer to an old query under a new one", async () => {
  let finishOld!: (value: SearchAnswer) => void, finishNew!: (value: SearchAnswer) => void;
  fakeFetch((url) => new Promise<SearchAnswer>((resolve) => {
    if (url.endsWith("=old")) finishOld = resolve;
    else finishNew = resolve;
  }));
  open("/search?q=old");
  expect(status()).toBe("Searching for “old”…");
  act(() => void navigate("/search?q=new"));
  await act(async () => finishOld(answer([result({ text: "old line" })])));
  expect(status()).toBe("Searching for “new”…");
  expect(screen.queryByText(/line 7/)).toBeNull();
  await act(async () => finishNew(answer([result({ text: "new line" })])));
  expect(status()).toBe("1 match for “new”");
});

it("updates when files change, and says so when the search fails", async () => {
  fakeFetch(() => answer());
  open("/search?q=atomic");
  await settle();
  fakeFetch(() => answer([result()]));
  FakeEventSource.open[0].change();
  await settle();
  expect(status()).toBe("1 match for “atomic”");

  fakeFetch(() => new Response("", { status: 500 }));
  act(() => void navigate("/search?q=other"));
  await settle();
  screen.getByText(/The viewer answered with an error \(500\)\./);
  expect(status()).toBe("");
});
