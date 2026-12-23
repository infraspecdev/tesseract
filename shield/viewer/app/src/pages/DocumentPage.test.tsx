import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveProvider } from "../api/live";
import * as markdown from "../markdown/Markdown";
import { FakeEventSource, fakeFetch, makeFeature, makeIndex, useFakeEventSource } from "../test/fakes";
import { DocumentPage } from "./DocumentPage";

const PATH = "docs/shield/a #1/trd.md";
const URL = "/doc/docs/shield/a%20%231/trd.md";
const TEXT = "# Doc title\n\nIntro\n\n## One\n\n<p id=\"raw\">raw</p>\n\n## Two {#second}\n\nlast\n";

let scrolled: Element[];
let resized: (() => void)[];
beforeEach(() => {
  useFakeEventSource();
  scrolled = [];
  resized = [];
  Element.prototype.scrollIntoView = function () {
    scrolled.push(this);
  };
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) {
      resized.push(callback);
    }
    observe() {}
    disconnect() {
      resized = [];
    }
  });
});
afterEach(() => void vi.restoreAllMocks());

/** Where the page went, in order. It goes there again when the headings are known. */
const places = () => scrolled.map((element) => element.textContent)
  .filter((text, i, all) => text !== all[i - 1]);

const serve = (text: string, format = "md", path = PATH) =>
  fakeFetch(() => ({ path, title: "TRD", kind: "trd", format, text }));
const missing = () => fakeFetch(() => new Response("{}", { status: 404 }));
const open = (address = URL) => render(
  <MemoryRouter initialEntries={["/", address]}>
    <Link to="/doc/other.md">Other</Link>
    <LiveProvider><DocumentPage /></LiveProvider>
  </MemoryRouter>,
);
const title = (name: string) => screen.findByRole("heading", { level: 1, name });
const change = async () => {
  FakeEventSource.open[0].change();
  await act(async () => {});
};

it("asks for the document in the address and shows it under its own title", async () => {
  const fetch = serve(TEXT);
  open();
  await title("Doc title");
  expect(fetch.mock.calls[0][0]).toBe("/api/document?path=docs%2Fshield%2Fa%20%231%2Ftrd.md");
  expect(document.title).toBe("Doc title - Shield");
  screen.getByRole("navigation", { name: "Contents" });
});

it("uses the title from the index when the document has none", async () => {
  serve("Just text");
  open();
  await title("TRD");
});

it.each([
  ["#second", "Two"], ["#two-second", "Two"], ["#raw", "raw"], ["?line=8", "raw"], ["?line=5", "One"],
  ["?line=999", "last"],
])("scrolls to %s after the document loads", async (target, text) => {
  serve(TEXT);
  open(URL + target);
  await title("Doc title");
  expect(places()).toEqual([text]);
});

it("scrolls to the hash after the document loads, and to ?line=N at the nearest block before it", async () => {
  serve(TEXT);
  open(`${URL}?line=4`);
  await title("Doc title");
  expect(places()).toEqual(["Intro"]);
  await userEvent.click(screen.getByRole("link", { name: "Two" }));
  expect(places()).toEqual(["Intro", "Two"]);
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Two" }));
});

it("leaves a block that Tab can reach within its reach", async () => {
  serve("Text\n\n```\ncode\n```\n");
  open(`${URL}?line=4`);
  await title("TRD");
  const code = screen.getByRole("group", { name: "Code" });
  expect(document.activeElement).toBe(code);
  expect(code.tabIndex).toBe(0);
});

it("opens a closed section that holds the target", async () => {
  serve("<details><summary>s</summary>\n\n## In {#in}\n\n</details>");
  open(`${URL}#in`);
  await title("TRD");
  expect(document.querySelector("details")!.open).toBe(true);
});

it("stays at the target while diagrams are drawn, until the reader scrolls", async () => {
  vi.spyOn(markdown, "Markdown").mockImplementation(() => <p id="x" aria-busy="true">target</p>);
  serve(TEXT);
  open(`${URL}#x`);
  await screen.findByText("target");
  expect(scrolled).toHaveLength(1);
  resized.forEach((callback) => callback());
  expect(scrolled).toHaveLength(2);
  window.dispatchEvent(new Event("wheel"));
  resized.forEach((callback) => callback());
  expect(scrolled).toHaveLength(2);
});

it("keeps the scroll position when the document changes", async () => {
  serve(TEXT);
  open(`${URL}#second`);
  await title("Doc title");
  const heading = screen.getByRole("heading", { name: "Two" });
  scrolled = [];
  serve(TEXT.replace("Intro", "Changed"));
  await change();
  screen.getByText("Changed");
  expect(screen.getByRole("heading", { name: "Two" })).toBe(heading); // not built anew
  expect(scrolled).toEqual([]);
  expect(window.scrollTo).not.toHaveBeenCalled();
});

it("starts at the top of the next document", async () => {
  serve(TEXT);
  open();
  await title("Doc title");
  vi.mocked(window.scrollTo).mockClear();
  serve("# Next");
  await userEvent.click(screen.getByRole("link", { name: "Other" }));
  await title("Next");
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
});

it("shows an HTML document in an iframe with an empty sandbox attribute", async () => {
  serve("<h1>Hi</h1><script>alert(1)</script>", "html");
  open();
  const frame = await screen.findByTitle<HTMLIFrameElement>("TRD");
  expect(frame.getAttribute("sandbox")).toBe("");
  expect(frame.getAttribute("srcdoc")).toContain("<h1>Hi</h1>");
  expect(frame.hasAttribute("src")).toBe(false);
  await title("TRD");
});

it("keeps the contents links of an HTML document working, and makes other links plain text", async () => {
  serve(`<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">
<html lang="en"><head><style>a > b { color: red }</style></head><body>
<a id="own" href=" #far &amp; away" target="_blank">1</a><map><area href="#x"></map>
<a href="trd.html">2</a><a href="https://example.com/#x">3</a><map><area href="/x"></map>
<svg><a href="y"></a><a xlink:href="#z"></a></svg><p title='href="#no"'>href="#no"</p></body></html>`, "html");
  open();
  const text = (await screen.findByTitle("TRD")).getAttribute("srcdoc")!;
  expect(text).toMatch(/^<!DOCTYPE html PUBLIC "-\/\/W3C\/\/DTD XHTML 1.0 Strict\/\/EN" "http:.*strict.dtd">\n?<html lang="en">/);
  expect(text).toContain("a > b { color: red }");
  const shown = new DOMParser().parseFromString(text, "text/html");
  expect([...shown.querySelectorAll("a, area")].map((link) => link.getAttribute("href"))).toEqual(
    ["about:srcdoc#far & away", "about:srcdoc#x", null, null, null, null, "about:srcdoc#z"]);
  expect(shown.querySelector("[target]")).toBeNull();
  expect(shown.querySelector("p")!.outerHTML).toBe("<p title=\"href=&quot;#no&quot;\">href=\"#no\"</p>");
});

it("does not add a doctype to an HTML document that has none", async () => {
  serve("<p>Old</p>", "html");
  open();
  expect((await screen.findByTitle("TRD")).getAttribute("srcdoc")).toMatch(/^<html>/);
});

it("shows a JSON document as text", async () => {
  serve('{"a": 1}', "json");
  open();
  await screen.findByText('{"a": 1}');
});

it("names the missing file, and shows the document again when it returns", async () => {
  missing();
  open();
  await title("trd.md was not found");
  screen.getByText(PATH);

  serve(TEXT);
  await change();
  await title("Doc title");
  missing();
  await change();
  await title("trd.md was not found");
  serve(TEXT);
  await change();
  await title("Doc title");
});

it("says what failed when the document cannot be loaded", async () => {
  fakeFetch(() => new Response("", { status: 500 }));
  open();
  await title("trd.md could not be loaded");
  screen.getByText(/The viewer answered with an error \(500\)\./);
});

it("names the file when it cannot be shown, keeps the app, and recovers when it changes", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = vi.spyOn(markdown, "Markdown").mockImplementation(() => {
    throw new Error("Too deep");
  });
  serve(TEXT);
  open();
  await title("trd.md could not be shown");
  screen.getByText(PATH);
  screen.getByText(/Too deep/);
  screen.getByRole("link", { name: "Other" });

  broken.mockRestore();
  serve(`${TEXT}more`);
  await change();
  await title("Doc title");
});

it("heads a feature's document with the feature, and plan.md with the plan's tabs", async () => {
  const folder = "docs/shield/backlog-20260527";
  const index = makeIndex({
    features: [makeFeature({
      documents: [
        { path: `${folder}/plan.md`, title: "Plan", kind: "plan", format: "md" },
        { path: `${folder}/plan.json`, title: "Plan", kind: "plan_json", format: "json" },
      ],
    })],
  });
  missing();
  render(
    <MemoryRouter initialEntries={[`/doc/${folder}/plan.md`]}>
      <LiveProvider><DocumentPage index={index} /></LiveProvider>
    </MemoryRouter>,
  );
  // Also while the document itself is missing.
  await title("plan.md was not found");
  screen.getByRole("navigation", { name: "Steps of Backlog" });
  const tab = screen.getByRole("link", { name: "Document" });
  expect(tab.getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "Stories" }).getAttribute("href"))
    .toBe("/feature/backlog-20260527/plan");
});

it("shows the feature's review runs beside a review document, and not beside others", async () => {
  const path = "docs/shield/backlog-20260527/reviews/plan/2026-05-29/summary.md";
  const summary = { path, title: "summary", kind: "review" as const, format: "md" as const };
  const run = {
    id: "2026-05-29", date: "2026-05-29", run: 1, verdict: null, summary, enhanced: null,
    reports: [], other: [],
  };
  const index = makeIndex({ features: [makeFeature({ reviews: { prd: [], code: [], plan: [run] } })] });
  serve("# Review", "md", path);
  render(
    <MemoryRouter initialEntries={[`/doc/${path}`]}>
      <Link to="/doc/docs/shield/backlog-20260527/trd.md">TRD</Link>
      <LiveProvider><DocumentPage index={index} /></LiveProvider>
    </MemoryRouter>,
  );
  await title("Review");
  screen.getByRole("navigation", { name: "Reviews" });
  expect(screen.getByRole("article").closest(".review-document")).not.toBeNull();
  await userEvent.click(screen.getByRole("link", { name: "TRD" }));
  expect(screen.queryByRole("navigation", { name: "Reviews" })).toBeNull();
});
