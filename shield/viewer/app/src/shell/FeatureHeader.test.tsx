import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import type { DocRef, Feature, ReviewRun } from "../api/types";
import { makeFeature } from "../test/fakes";
import { currentStep, FeatureHeader } from "./FeatureHeader";
import { latestRuns } from "./reviews";

const FOLDER = "docs/shield/backlog-20260527";
const ref = (name: string, kind: DocRef["kind"] = "other"): DocRef =>
  ({ path: `${FOLDER}/${name}`, title: name, kind, format: name.split(".").at(-1) as DocRef["format"] });
const run = (id: string, date: string | null): ReviewRun => ({
  id, date, run: 1, verdict: null, summary: ref(`reviews/${id}/summary.md`, "review"),
  enhanced: null, reports: [], other: [],
});
const documents = [ref("prd.md", "prd"), ref("trd.md", "trd"), ref("plan.md", "plan"),
  ref("plan.json", "plan_json"), ref("lld-a.md", "lld"), ref("lld-b.md", "lld")];

const show = (feature: Feature, current: Parameters<typeof FeatureHeader>[0]["current"] = null,
  address = "/feature/backlog-20260527") =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <FeatureHeader feature={feature} current={current} />
    </MemoryRouter>,
  );
const link = (name: string | RegExp) => screen.getByRole("link", { name });

it("links steps that have a file, and marks the current one with aria-current", () => {
  show(makeFeature({ documents }), "trd", `/doc/${FOLDER}/trd.md`);
  expect(link("Backlog").getAttribute("href")).toBe("/feature/backlog-20260527");
  expect(link("PRD done").getAttribute("href")).toBe(`/doc/${FOLDER}/prd.md`);
  expect(link("TRD done").getAttribute("aria-current")).toBe("page");
  expect(link("Plan done").getAttribute("href")).toBe("/feature/backlog-20260527/plan");
  expect(link("Build started").getAttribute("href")).toBe("/feature/backlog-20260527/plan");
  expect(document.querySelectorAll("[aria-current]")).toHaveLength(1);
  // No file: plain text, which still tells its state.
  expect(screen.queryByRole("link", { name: /Research/ })).toBeNull();
  const steps = within(screen.getByRole("list")).getAllByRole("listitem");
  expect(steps[0].textContent).toBe("Research not started");
});

it("opens a plan without plan.json as a document", () => {
  const steps = makeFeature().steps.map((step) =>
    step.name === "plan" ? { ...step, path: `${FOLDER}/plan.html` } : step);
  show(makeFeature({ steps, documents: [ref("plan.html", "plan")] }), "plan", `/doc/${FOLDER}/plan.html`);
  expect(link("Plan done").getAttribute("href")).toBe(`/doc/${FOLDER}/plan.html`);
  expect(link("Build started").getAttribute("href")).toBe(`/doc/${FOLDER}/plan.html`);
});

it("shows component designs and reviews, and opens the newest review", () => {
  show(makeFeature({
    documents,
    reviews: {
      prd: [run("2026-05-27", "2026-05-27")],
      plan: [run("2026-05-29", "2026-05-29"), run("2026-05-27b", "2026-05-27")],
      code: [run("1-old", null)],
    },
  }));
  expect(link("Component designs (2)").getAttribute("href"))
    .toBe("/feature/backlog-20260527#component-designs");
  expect(link("Reviews (4)").getAttribute("href"))
    .toBe(`/doc/${FOLDER}/reviews/2026-05-29/summary.md`);
});

it("hides component designs and reviews when there are none", () => {
  show(makeFeature());
  expect(screen.queryByText(/Component designs/)).toBeNull();
  expect(screen.queryByText(/Reviews/)).toBeNull();
});

it.each([
  ["prd.md", "prd"], ["trd.md", "trd"], ["plan.md", "plan"], ["lld-a.md", "designs"],
  ["reviews/2026-05-29/summary.md", "reviews"], ["notes.md", null],
])("knows that %s belongs to %s", (name, step) => {
  const feature = makeFeature({
    documents, reviews: { prd: [], plan: [run("2026-05-29", "2026-05-29")], code: [] },
  });
  expect(currentStep(feature, `${FOLDER}/${name}`)).toBe(step);
});

it("takes the first dated run as the newest of its type, else the first run", () => {
  const reviews = {
    prd: [run("9-old", null), run("2026-05-29", "2026-05-29")],
    plan: [run("2026-05-27", "2026-05-27")],
    code: [run("2-b", null), run("1-a", null)],
  };
  expect(latestRuns(makeFeature({ reviews })).map(({ type, run, runs }) => [type, run.id, runs]))
    .toEqual([["prd", "2026-05-29", 2], ["plan", "2026-05-27", 1], ["code", "2-b", 2]]);
});
