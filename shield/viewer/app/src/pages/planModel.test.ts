import { expect, it } from "vitest";
import { assignKeys, groupByMilestone, statusInfo, storiesOf, type Keyed } from "./planModel";

const story = (id: string, status: unknown, milestone_id: unknown = "M1") =>
  ({ id, name: `Story ${id}`, status, milestone_id });
const plan = (stories: unknown[], milestones: unknown = [{ id: "M1", name: "One" }]) =>
  ({ milestones, epics: [{ stories }] });
const stories = (value: unknown) => groupByMilestone(value).flatMap((group) => group.stories);

it("keeps the milestone order from the plan and counts done and completed as finished", () => {
  const groups = groupByMilestone(plan(
    [story("a", "done", "M2"), story("b", "completed", "M2"), story("c", "ready", "M1"),
      // The server compares exactly, so these are not finished.
      story("d", "Done", "M2"), story("e", " done", "M2"), story("f", ["done"], "M2")],
    [{ id: "M2", name: "Second", outcome: "It works" }, { id: "M1", name: "First" }, { id: "M3", name: "Empty" }],
  ));
  expect(groups.map(({ id, name, outcome, finished, total }) => [id, name, outcome, finished, total]))
    .toEqual([["M2", "Second", "It works", 2, 5], ["M1", "First", undefined, 0, 1], ["M3", "Empty", undefined, 0, 0]]);
});

it("puts stories with a missing or unknown milestone under No milestone, last", () => {
  const groups = groupByMilestone(plan(
    [story("a", "done", "M9"), { id: "b" }, story("c", "ready")]));
  expect(groups.map((group) => [group.id, group.name, group.total, group.finished]))
    .toEqual([["M1", "One", 1, 0], [null, "No milestone", 2, 1]]);
});

it.each([
  null, undefined, [], {}, "plan", 3, { epics: null }, { epics: "x" }, { epics: [null, 3, []] },
  { epics: [{ stories: [3, null, "s", []] }] }, { epics: [{ stories: "s" }] },
  { milestones: "M1", epics: {} },
])("returns what it can for %j", (value) => {
  expect(groupByMilestone(value)).toEqual([]);
});

it("counts every story object, as the server does, however little it holds", () => {
  const found = stories({ epics: [{ stories: [{}, { name: {} }, { name: "  " }] }, { stories: [{ name: 7 }] }] });
  expect(found.map((one) => one.name)).toEqual(["Untitled story", "Untitled story", "Untitled story", "7"]);
});

it("leaves out values of the wrong type and keeps text and numbers", () => {
  const [one] = stories(plan([{
    id: {}, name: "n", priority: [], description: { a: 1 }, assignee: false,
    tasks: "one task", acceptance_criteria: [1, null, {}, [], "two", " "],
    design_refs: [null, 3, {}, { label: {} }, { label: "no url", anchor_url: null },
      { anchor_url: "trd.md" }, { label: "bad", anchor_url: 5 }],
    pm_url: {},
  }]));
  expect(one).toMatchObject({
    id: undefined, priority: undefined, description: undefined, assignee: undefined, pmUrl: undefined,
    tasks: ["one task"], criteria: ["1", "two"],
    designRefs: [{ label: "no url", href: undefined }, { label: "trd.md", href: "trd.md" }, { label: "bad" }],
  });
});

it.each([
  ["https://pm.example/t/1", "https://pm.example/t/1"], [" HTTP://pm.example ", "http://pm.example/"],
  ["javascript:alert(1)", undefined], ["java\nscript:alert(1)", undefined], ["httpx://a", undefined],
  ["data:text/html,x", undefined], ["/relative", undefined], ["http", undefined],
])("takes pm_url %j as %j", (given, expected) => {
  expect(stories(plan([{ pm_url: given }]))[0].pmUrl).toBe(expected);
});

it.each([
  ["ready", "Ready"], ["in-progress", "In progress"], ["in-review", "In review"], ["done", "Finished"],
  ["completed", "Finished"], ["blocked", "Blocked"], ["Parked", "Parked"], ["constructor", "constructor"],
  ["__proto__", "__proto__"], [4, "4"], [undefined, "No status"], [{}, "No status"],
])("names the status %j %s", (status, word) => {
  expect(statusInfo(stories(plan([{ status }]))[0].status).word).toBe(word);
});

it("gives each known status its own shape", () => {
  const shapes = ["ready", "in-progress", "in-review", "done", "blocked", "odd"]
    .map((status) => statusInfo(status).shape);
  expect(new Set(shapes).size).toBe(6);
});

const listed = (...list: object[]) => storiesOf({ epics: [{ stories: list }] });
/** The keys after each of these plans, one after the other. */
const keysThrough = (...plans: object[][]) => {
  let keyed: Keyed = { stories: [], used: 0 };
  return plans.map((plan) => {
    keyed = assignKeys(keyed, listed(...plan));
    return keyed.stories.map((one) => one.key);
  });
};
const a = { id: "S1", name: "A", description: "a" };
const b = { ...a, description: "b" };

it.each([
  ["found by id and name", [a], [{ id: "S2", name: "A" }, a], [null, 0]],
  ["renamed", [a], [{ ...a, name: "B" }], [0]],
  ["told from a namesake by its content", [a, b], [b, a], [1, 0]],
  ["rewritten, beside an unchanged namesake", [a, b], [a, { ...a, description: "c" }], [0, 1]],
  ["all rewritten", [a, b], [{ ...a, description: "c" }, { ...a, description: "d" }], [0, 1]],
  ["gone, while a namesake stays", [a, b], [b], [1]],
  ["gone, while a story with its id stays", [a, { ...a, name: "B" }], [{ ...a, name: "B" }], [1]],
  ["without an id and renamed", [{ name: "A" }], [{ name: "B" }], [null]],
  ["the same in everything as another", [a, a], [{ id: "S0" }, a, a], [null, 0, 1]],
])("hands on the key of a story %s", (_, before, after, from) => {
  const [first, then] = keysThrough(before, after);
  expect(new Set(then).size).toBe(then.length);
  // Null: a key that no story had before.
  expect(then.map((key) => (first.includes(key) ? first.indexOf(key) : null))).toEqual(from);
});

it("never gives a key out twice", () => {
  const [first, , last] = keysThrough([a], [], [a]);
  expect(last).not.toEqual(first);
});
