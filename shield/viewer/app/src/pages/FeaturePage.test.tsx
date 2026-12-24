import { act, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { LiveProvider } from "../api/live";
import type { DocRef, Feature, ReviewRun } from "../api/types";
import { fakeFetch, makeFeature, makeIndex, useFakeEventSource } from "../test/fakes";
import { FeaturePage } from "./FeaturePage";

let scrolled: Element[];
beforeEach(() => {
  useFakeEventSource();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  scrolled = [];
  Element.prototype.scrollIntoView = function () {
    scrolled.push(this);
  };
});

const FOLDER = "docs/shield/backlog-20260527";
const ref = (name: string, title: string, kind: DocRef["kind"]): DocRef =>
  ({ path: `${FOLDER}/${name}`, title, kind, format: name.split(".").at(-1) as DocRef["format"] });
const run = (id: string, date: string | null, verdict: string | null, number = 1): ReviewRun => ({
  id, date, run: number, verdict, summary: ref(`${id}/summary.md`, "summary", "review"),
  enhanced: null, reports: [], other: [],
});
const feature = makeFeature({
  documents: [ref("prd.md", "PRD", "prd"), ref("plan.md", "Plan", "plan"),
    ref("plan.json", "Plan", "plan_json"), ref("lld-store.md", "store", "lld")],
  other: [ref("notes.md", "notes", "other")],
  reviews: {
    prd: [run("prd-2", "2026-05-27", "Ready, 3.12", 2), run("prd-1", "2026-05-27", "Needs work")],
    plan: [run("plan-2", "2026-05-29", "Ready, B+")],
    // Not a real date, and no verdict.
    code: [run("3-first", null, null)],
  },
});
const plan = {
  plan: {
    milestones: [{ id: "M1", name: "Store" }],
    epics: [{ stories: [{ milestone_id: "M1", status: "done" }, { milestone_id: "M1" }] }],
  },
  error: null,
};

const open = async (shown: Feature = feature, address = "/feature/backlog-20260527", answer: unknown = plan) => {
  fakeFetch(() => answer);
  render(
    <MemoryRouter initialEntries={[address]}>
      <LiveProvider><FeaturePage index={makeIndex({ features: [shown] })} /></LiveProvider>
    </MemoryRouter>,
  );
  await act(async () => {}); // the plan arrives
};
const section = (name: string) => within(screen.getByRole("region", { name }));
const links = (name: string) =>
  section(name).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);

it("lists documents, milestones, latest reviews and other files", async () => {
  await open();
  screen.getByRole("heading", { level: 1, name: "Overview" });
  expect(document.title).toBe("Backlog overview - Shield");
  await screen.findByRole("heading", { level: 2, name: "Milestones" });
  section("Milestones").getByText("M1 Store");
  section("Milestones").getByText("1 of 2");
  expect(links("Documents")).toEqual([
    ["PRD", `/doc/${FOLDER}/prd.md`], ["Plan", "/feature/backlog-20260527/plan"],
  ]);
  section("Documents").getByText("2 stories in 1 milestone");
  expect(links("Component designs")).toEqual([["store", `/doc/${FOLDER}/lld-store.md`]]);
  expect(links("Latest reviews")).toEqual([
    ["Plan, 29 May 2026", `/doc/${FOLDER}/plan-2/summary.md`],
    ["PRD, 27 May 2026, run 2", `/doc/${FOLDER}/prd-2/summary.md`],
    ["Code, 3-first", `/doc/${FOLDER}/3-first/summary.md`],
  ]);
  section("Latest reviews").getByText("Ready, 3.12. 1 earlier run");
  section("Latest reviews").getByText("No verdict");
  expect(links("Other files")).toEqual([["notes", `/doc/${FOLDER}/notes.md`]]);
});

it("leaves out sections that would be empty", async () => {
  // Without a plan.json the server answers with no plan.
  await open(makeFeature({ documents: [] }), undefined, { plan: null, error: null });
  screen.getByText("No documents yet.");
  for (const name of ["Component designs", "Milestones", "Latest reviews", "Other files"]) {
    expect(screen.queryByRole("region", { name })).toBeNull();
  }
});

it("shows a review date that is not a real date as written", async () => {
  await open(makeFeature({ reviews: { prd: [], plan: [run("x", "2026-13-45", null)], code: [] } }));
  expect(links("Latest reviews")[0][0]).toBe("Plan, 2026-13-45");
});

it("says why there are no milestones when plan.json is broken", async () => {
  await open(feature, undefined, { plan: null, error: "plan.json is not valid JSON" });
  await screen.findByText("plan.json is not valid JSON");
});

it("goes to the component designs when the address asks for them", async () => {
  await open(feature, "/feature/backlog-20260527#component-designs");
  // More than once, because the milestones arrive later and take up space.
  expect(new Set(scrolled)).toEqual(new Set([screen.getByRole("region", { name: "Component designs" })]));
});

it("shows not found for an unknown feature", async () => {
  await open(feature, "/feature/a%2Fb");
  screen.getByRole("heading", { level: 1, name: "a/b was not found" });
  screen.getByText(/no feature/);
});

it("shows the dated run as the latest when an undated folder is listed first", async () => {
  await open(makeFeature({
    reviews: { prd: [], code: [], plan: [run("9-old", null, "Old"), run("new", "2026-05-29", "New")] },
  }));
  expect(links("Latest reviews")).toEqual([["Plan, 29 May 2026", `/doc/${FOLDER}/new/summary.md`]]);
});
