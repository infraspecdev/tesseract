import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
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
    <StrictMode>
      <MemoryRouter initialEntries={[address]}>
        <LiveProvider><PlanPage index={makeIndex({ features: [shown] })} /></LiveProvider>
      </MemoryRouter>
    </StrictMode>,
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

const rawLink = () => screen.queryByRole("link", { name: "View plan.json" })?.getAttribute("href");

it.each([
  ["lists stories", () => planOf(story("S1")), "Story S1"],
  ["is broken", () => ({ plan: null, error: "plan.json is not valid JSON" }), /not valid JSON/],
])("links to the file itself when plan.json %s", async (_, answer, shown) => {
  open(answer);
  await screen.findByText(shown);
  expect(rawLink()).toBe(`/doc/${FOLDER}/plan.json`);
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

it("says so when the feature has no plan.json", async () => {
  open(() => ({ plan: null, error: null }), makeFeature({ documents: [] }));
  await act(async () => {});
  screen.getByText(/no plan\.json/);
  expect(rawLink()).toBeUndefined();
});

it("shows not found for an unknown feature", () => {
  open(() => planOf(), feature, "/feature/nope/plan");
  screen.getByRole("heading", { level: 1, name: "nope was not found" });
});

const one = story("S1", { name: "One", description: "first" });
const openNames = () =>
  [...document.querySelectorAll("details")].filter((box) => box.open)
    .map((box) => `${box.querySelector(".story-name")!.textContent}: ${box.querySelector(".story-text")?.textContent}`);

const namesake = { name: "X", description: "mine" };
const twin = { ...one, description: "other" };
it.each<[string, object[], number, object[], string]>([
  ["a story with the same id arrives", [one], 0, [story("S1", { name: "Copy" }), one], "One: first"],
  ["a story with the same id leaves", [one, story("S1", { name: "Two" })], 0, [one], "One: first"],
  ["a story with no id gets a namesake above it", [namesake], 0,
    [{ name: "X", description: "new" }, namesake], "X: mine"],
  ["a twin with the same id and name arrives above it", [one], 0, [twin, one], "One: first"],
  ["a twin with the same id and name leaves", [twin, one], 1, [one], "One: first"],
  ["it is renamed", [one], 0, [{ ...one, name: "Renamed" }], "Renamed: first"],
  ["its description is rewritten", [one, story("S2")], 0,
    [{ ...one, description: "new" }, story("S2")], "One: new"],
])("keeps the opened story, and only that one, open when %s", async (_, before, mine, after, expected) => {
  open(() => planOf(...before));
  const boxes = await screen.findAllByRole("group");
  await userEvent.click(boxes[mine].querySelector("summary")!);
  await change(() => planOf(...after));
  expect(openNames()).toEqual([expected]);
});

it("does not open the twin of an opened story that was removed", async () => {
  const two = story("S1", { name: "Two" });
  open(() => planOf(one, two));
  await userEvent.click(await screen.findByText("One"));
  await change(() => planOf(two));
  expect(openNames()).toEqual([]);
});

it("keeps a renamed story open when a namesake of its old name arrives", async () => {
  open(() => planOf(one));
  await userEvent.click(await screen.findByText("One"));
  await change(() => planOf({ ...one, name: "Renamed" }));
  await change(() => planOf(story("S1", { name: "One" }), { ...one, name: "Renamed" }));
  expect(openNames()).toEqual(["Renamed: first"]);
});

it("stays closed once the reader closes it", async () => {
  open(() => planOf(one));
  await userEvent.click(await screen.findByText("One"));
  await userEvent.click(screen.getByText("One"));
  await change(() => planOf(story("S0"), one));
  expect(openNames()).toEqual([]);
});

it.each([
  ["loads", () => new Promise(() => {}), "Loading…"],
  ["fails", () => new Response("", { status: 500 }), /answered with an error \(500\)/],
  ["is not found", () => new Response("", { status: 404 }), /no feature named/],
])("has one title and one h1 while the plan %s", async (_, answer, message) => {
  open(answer);
  await screen.findByText(message);
  expect([...document.querySelectorAll("title")].map((title) => title.textContent)).toEqual(["Backlog plan - Shield"]);
  expect(screen.getAllByRole("heading", { level: 1 }).map((h1) => h1.textContent)).toEqual(["Plan"]);
});

it("shows on each story that it opens, without saying it twice", async () => {
  open(() => planOf(one));
  await screen.findByText("One");
  const chevron = document.querySelector("summary > .story-chevron")!;
  expect(chevron.getAttribute("aria-hidden")).toBe("true");
  expect(chevron).toBe(chevron.parentElement!.lastElementChild);
});

const second = { ...one, description: "second" };
const click = async (description: string) =>
  userEvent.click((await screen.findByText(description)).closest("details")!.querySelector("summary")!);

it("keeps the second of two namesakes open, not the first, when it is rewritten", async () => {
  open(() => planOf(one, second));
  await click("second");
  await change(() => planOf(one, { ...second, description: "rewritten" }));
  expect(openNames()).toEqual(["One: rewritten"]);
});

it.each([
  ["updated", [{ ...one, status: "done" }, second], ["One: first", "One: second"]],
  ["rewritten", [{ ...one, description: "a" }, { ...second, description: "b" }], ["One: a", "One: b"]],
])("keeps two opened namesakes both open when they are %s", async (_, after, expected) => {
  open(() => planOf(one, second));
  await click("first");
  await click("second");
  await change(() => planOf(...after));
  expect(openNames()).toEqual(expected);
});

it("keeps the focus on the summary of a story that is renamed", async () => {
  open(() => planOf(one, story("S2")));
  await click("first");
  const summary = screen.getByText("One").closest("summary")!;
  summary.focus();
  await change(() => planOf({ ...one, name: "Renamed" }, story("S2")));
  expect(screen.getByText("Renamed").closest("summary")).toBe(summary);
  expect(document.activeElement).toBe(summary);
});

it.each([
  ["cannot be read", { plan: null, error: "plan.json is not valid JSON" }],
  ["is briefly gone", { plan: null, error: null }],
])("brings the stories back as they were after the file %s", async (_, broken) => {
  open(() => planOf(one, second));
  await click("second");
  await change(() => broken);
  expect(document.querySelectorAll("details")).toHaveLength(0);
  await change(() => planOf({ ...one, status: "done" }, second));
  expect(openNames()).toEqual(["One: second"]);
});

it("keeps a story open that moves to another milestone", async () => {
  open(() => planOf(one, second));
  await click("second");
  await change(() => planOf(one, { ...second, milestone_id: "gone" }));
  expect(openNames()).toEqual(["One: second"]);
});
