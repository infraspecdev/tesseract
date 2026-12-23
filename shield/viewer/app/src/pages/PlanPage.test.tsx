import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { LiveProvider } from "../api/live";
import { FakeEventSource, fakeFetch, makeFeature, makeIndex, useFakeEventSource } from "../test/fakes";
import { PlanPage } from "./PlanPage";

beforeEach(() => {
  useFakeEventSource();
  vi.stubGlobal("scrollTo", vi.fn());
});

const FOLDER = "docs/shield/backlog-20260527";
const json = { path: `${FOLDER}/plan.json`, title: "Plan", kind: "plan_json" as const, format: "json" as const };
const md = { path: `${FOLDER}/plan.md`, title: "Plan", kind: "plan" as const, format: "md" as const };
const feature = makeFeature({ documents: [md, json] });

const story = (id: string, changes: object = {}) => ({
  id, name: `Story ${id}`, status: "ready", priority: "high", milestone_id: "M1", ...changes,
});
const planOf = (...stories: unknown[]) =>
  ({ plan: { milestones: [{ id: "M1", name: "First" }], epics: [{ stories }] }, error: null });

const open = (answer: () => unknown, shown = feature, address = "/feature/backlog-20260527/plan") => {
  const fetch = fakeFetch(answer);
  render(
    <MemoryRouter initialEntries={[address]}>
      <LiveProvider><PlanPage index={makeIndex({ features: [shown] })} /></LiveProvider>
    </MemoryRouter>,
  );
  return fetch;
};
const change = async (answer: () => unknown) => {
  fakeFetch(answer);
  FakeEventSource.open[0].change();
  await act(async () => {});
};
/** The <details> of the story with this name. */
const details = (name: string) => screen.getByText(name).closest("details")!;

it("asks for the plan of the feature in the address and groups the stories", async () => {
  const fetch = open(() => planOf(story("S1", { status: "done" }), story("S2", { milestone_id: "M7" })));
  await screen.findByRole("heading", { level: 2, name: "M1 First" });
  expect(fetch.mock.calls[0][0]).toBe("/api/plan?feature=backlog-20260527");
  screen.getByRole("heading", { level: 2, name: "No milestone" });
  screen.getByText("1 of 1");
  screen.getByText("0 of 1");
  expect(document.title).toBe("Backlog plan - Shield");
});

it("shows status as text for every known status and an unknown one as written", async () => {
  const statuses = ["ready", "in-progress", "in-review", "done", "completed", "blocked", "Parked"];
  open(() => planOf(...statuses.map((status, i) => story(`S${i}`, { status }))));
  await screen.findByText("Story S0");
  expect(statuses.map((_, i) => details(`Story S${i}`).querySelector(".story-status")!.textContent))
    .toEqual(["Ready", "In progress", "In review", "Finished", "Finished", "Blocked", "Parked"]);
  const summary = details("Story S0").querySelector("summary")!;
  expect(summary.textContent).toBe("Story S0ReadyHighS0");
});

it("opens a story to its tasks, acceptance criteria and design links", async () => {
  open(() => planOf(story("S1", {
    description: "Do <b>it</b> **now**", tasks: ["Write it"], acceptance_criteria: ["It works"],
    assignee: "Sam", pm_url: "https://pm.example/1",
    design_refs: [
      { label: "APIs", anchor_url: "trd.md#apis-involved" },
      { label: "Outside", anchor_url: "../../../../x.md" },
      { label: "Script", anchor_url: "javascript:alert(1)" },
      { label: "Later", anchor_url: null },
    ],
  })));
  await userEvent.click(await screen.findByText("Story S1"));
  const box = within(details("Story S1"));
  expect(details("Story S1").open).toBe(true);
  box.getByText("Do <b>it</b> **now**");
  box.getByText("Write it");
  box.getByText("It works");
  box.getByText("Sam");
  expect(box.getByRole("link", { name: "APIs" }).getAttribute("href")).toBe(`/doc/${FOLDER}/trd.md#apis-involved`);
  for (const name of ["Outside", "Script", "Later"]) {
    box.getByText(name);
    expect(box.queryByRole("link", { name })).toBeNull();
  }
  const pm = box.getByRole("link", { name: "Open in PM tool" });
  expect([pm.getAttribute("href"), pm.getAttribute("target"), pm.getAttribute("rel")])
    .toEqual(["https://pm.example/1", "_blank", "noopener noreferrer"]);
});

it("does not link a pm_url that is not http(s)", async () => {
  open(() => planOf(story("S1", { pm_url: "javascript:alert(1)" }), story("S2", { pm_url: "httpfoo" })));
  await screen.findByText("Story S1");
  expect(screen.queryByRole("link", { name: "Open in PM tool" })).toBeNull();
});

it("does not crash on values of the wrong type", async () => {
  const junk = [null, 5, "s", true, [], [1, {}], { a: { b: 1 } }];
  const fields = ["id", "name", "status", "priority", "milestone_id", "description", "tasks",
    "acceptance_criteria", "assignee", "design_refs", "pm_url"];
  const stories = junk.map((value) => Object.fromEntries(fields.map((field) => [field, value])));
  const refs = junk.map((value) => ({ label: value, anchor_url: value }));
  open(() => ({
    plan: {
      milestones: [...junk, { id: {}, name: {} }, { id: "M1", name: {}, outcome: [] }, { id: "M1" }],
      epics: [{ stories: [...stories, ...junk, { design_refs: refs }] }],
    },
    error: null,
  }));
  await screen.findByRole("heading", { level: 2, name: "M1" });
  // The objects among the stories are counted: each of junk's one object, and the last.
  expect(document.querySelectorAll("details")).toHaveLength(9);
});

it("shows the error for a broken plan.json, then the stories once it is fixed", async () => {
  open(() => ({ plan: null, error: "plan.json is not valid JSON: Expecting value (line 2, column 1)" }));
  await screen.findByText(/plan\.json is not valid JSON/);
  screen.getByText(`${FOLDER}/plan.json`);
  expect(screen.getByRole("link", { name: "Document" }).getAttribute("href")).toBe(`/doc/${FOLDER}/plan.md`);
  await change(() => planOf(story("S1")));
  screen.getByText("Story S1");
  expect(screen.queryByText(/not valid JSON/)).toBeNull();
});

it("says so when a plan lists no stories", async () => {
  open(() => ({ plan: {}, error: null }));
  await screen.findByText("This plan lists no stories.");
});

it("keeps an opened story open after a live update", async () => {
  const one = story("S1"), two = story("S2"), twin = story("S2", { name: "Twin" });
  open(() => planOf(one, two, twin));
  await userEvent.click(await screen.findByText("Story S1"));
  await userEvent.click(screen.getByText("Twin"));
  await change(() => planOf(story("S0"), twin, two, { ...one, milestone_id: "gone", status: "done" }));
  expect(["Story S0", "Story S1", "Story S2", "Twin"].map((name) => details(name).open))
    .toEqual([false, true, false, true]);
  // Also through a moment when the file cannot be read.
  await change(() => ({ plan: null, error: "plan.json is not valid JSON" }));
  await change(() => planOf(one, two, twin));
  expect(details("Story S1").open).toBe(true);
  expect(details("Story S2").open).toBe(false);
});

it("has two tabs as links, and no Document tab without plan.md", async () => {
  open(() => planOf(story("S1")));
  const tabs = within(await screen.findByRole("navigation", { name: "Plan views" }));
  expect(tabs.getByRole("link", { name: "Stories" }).getAttribute("aria-current")).toBe("page");
  expect(tabs.getByRole("link", { name: "Document" }).getAttribute("aria-current")).toBeNull();
  expect(screen.queryByRole("tab")).toBeNull();
});

it("hides the Document tab when there is no plan.md", async () => {
  open(() => planOf(story("S1")), makeFeature({ documents: [json] }));
  await screen.findByText("Story S1");
  expect(screen.queryByRole("link", { name: "Document" })).toBeNull();
});

it("says so when the feature has no plan.json", () => {
  open(() => ({ plan: null, error: null }), makeFeature({ documents: [] }));
  screen.getByText(/no plan\.json/);
});

it("shows not found for an unknown feature", () => {
  open(() => planOf(), feature, "/feature/nope/plan");
  screen.getByRole("heading", { level: 1, name: "nope was not found" });
});
