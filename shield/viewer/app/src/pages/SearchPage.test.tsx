import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { LiveProvider } from "../api/live";
import type { DocRef, Index, SearchAnswer, SearchResult } from "../api/types";
import { Sidebar } from "../shell/Sidebar";
import { FakeEventSource, fakeFetch, makeFeature, makeIndex, useFakeEventSource } from "../test/fakes";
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
const open = (address: string, index: Index = INDEX) => render(
  <MemoryRouter initialEntries={[address]}>
    <Spy />
    <LiveProvider>
      <Sidebar index={index} />
      <main><SearchPage index={index} /></main>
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

const FOLDER = "docs/shield/backlog-20260527";
const doc = (path: string, title: string, kind: DocRef["kind"] = "other"): DocRef =>
  ({ path, title, kind, format: path.endsWith(".json") ? "json" : "md" });

const NAMED = makeIndex({
  features: [makeFeature({
    title: "Straße work",
    documents: [
      doc(`${FOLDER}/trd.md`, "TRD", "trd"),
      doc(`${FOLDER}/plan.json`, "Plan", "plan_json"),
    ],
    other: [doc(`${FOLDER}/notes/spike results.md`, "spike results")],
    reviews: {
      prd: [], code: [],
      plan: [{
        id: "2026-05-27", date: "2026-05-27", run: 1, verdict: null, enhanced: null, other: [],
        summary: doc(`${FOLDER}/reviews/plan/2026-05-27/summary.md`, "summary", "review"),
        reports: [doc(`${FOLDER}/reviews/plan/2026-05-27/detailed/agile-coach.md`, "agile coach", "review")],
      }],
    },
  })],
  designDocs: [doc("docs/lld/lld-store.md", "store", "lld")],
  other: [doc("docs/shield/animal notes.md", "animal notes")],
});

/** The links under "Names", each with what is said about it. */
const names = () => {
  const section = screen.queryByRole("region", { name: "Names" });
  return [...(section?.querySelectorAll("li") ?? [])].map((item) => {
    const link = item.querySelector("a")!;
    return [link.textContent, link.getAttribute("href"), item.querySelector("span")!.textContent];
  });
};

async function search(query: string, found: SearchResult[] = [], index = NAMED) {
  fakeFetch(() => answer(found));
  open(`/search?q=${encodeURIComponent(query)}`, index);
  await settle();
}

it.each([
  ["a feature by its title, folded as text is", "STRASSE",
    ["Straße work", "/feature/backlog-20260527", "Feature, backlog-20260527"]],
  ["a feature by its folder", "log-2026",
    ["Straße work", "/feature/backlog-20260527", "Feature, backlog-20260527"]],
  ["a document by its title or file name", "trd",
    ["TRD", `/doc/${FOLDER}/trd.md`, "Straße work, trd.md"]],
  ["plan.json, which opens the stories", "plan.json",
    ["Plan", "/feature/backlog-20260527/plan", "Straße work, plan.json"]],
  ["another file of a feature, by several words as one phrase", "spike results",
    ["spike results", `/doc/${FOLDER}/notes/spike%20results.md`, "Straße work, spike results.md"]],
  ["a review report", "agile",
    ["agile coach", `/doc/${FOLDER}/reviews/plan/2026-05-27/detailed/agile-coach.md`,
      "Straße work, Plan review 27 May 2026, agile-coach.md"]],
  ["a design doc", "lld-st", ["store", "/doc/docs/lld/lld-store.md", "Design docs, lld-store.md"]],
  ["another file", "animal",
    ["animal notes", "/doc/docs/shield/animal%20notes.md", "Other files, animal notes.md"]],
])("finds %s", async (_, query, row) => {
  await search(query);
  expect(names()).toEqual([row]);
  expect(status()).toBe(`1 name for “${query}”`);
});

it("does not take the words of a query apart", async () => {
  await search("results spike");
  expect(names()).toEqual([]);
  expect(status()).toBe("No matches for “results spike”");
});

it("puts names before the text matches, and counts them apart", async () => {
  fakeFetch(() => answer([result()], false, { [`${FOLDER}/trd.md`]: 3 }));
  open("/search?q=or", NAMED);
  await settle();
  expect(status()).toBe("2 names and 4 matches for “or”");
  expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent))
    .toEqual(["Names", "Straße work"]);

  fakeFetch(() => answer([result()], true));
  FakeEventSource.open[0].change();
  await settle();
  expect(status()).toBe("2 names for “or”. Showing the first 1 matches");
});

it("lists twenty names, and says how many more there are", async () => {
  const other = Array.from({ length: 23 }, (_, i) => doc(`docs/shield/zebra-${i}.md`, `zebra ${i}`));
  await search("zebra", [], makeIndex({ other }));
  expect(names()).toHaveLength(20);
  expect(status()).toBe("23 names for “zebra”");
  screen.getByText("3 more names match.");
});

it("lists a file once, and no names for a query too short to search", async () => {
  const lld = doc("docs/lld/lld-store.md", "store", "lld");
  await search("store", [], makeIndex({ features: [makeFeature({ documents: [lld] })], designDocs: [lld] }));
  expect(names()).toEqual([["store", "/doc/docs/lld/lld-store.md", "Backlog, lld-store.md"]]);
  act(() => void navigate("/search?q=s"));
  await settle();
  expect(names()).toEqual([]);
});
