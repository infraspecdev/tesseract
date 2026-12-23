import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { Index, ReviewRun } from "../api/types";
import { makeFeature, makeIndex } from "../test/fakes";
import { HomePage } from "./HomePage";

const show = (index: Index) => render(<MemoryRouter><HomePage index={index} /></MemoryRouter>);
const row = (name: string) => within(screen.getByRole("row", { name: new RegExp(name) }));
const run = (id: string): ReviewRun => ({
  id, date: null, run: 1, verdict: null, summary: null, enhanced: null, reports: [], other: [],
});

it("shows a row per feature with an accessible name for each step state", () => {
  show(makeIndex({ features: [makeFeature(), makeFeature({ id: "b #2", title: "Second" })] }));
  expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(
    ["Feature", "Research", "PRD", "TRD", "Plan", "Build", "Stories finished"]);
  expect(row("Backlog").getAllByRole("img").map((step) => step.getAttribute("aria-label"))).toEqual(
    ["Research not started", "PRD done", "TRD done", "Plan done", "Build started"]);
  row("Backlog").getByText("Started 27 May 2026");
  expect(row("Second").getByRole("link").getAttribute("href")).toBe("/feature/b%20%232");
});

it("shows how many reviews there are under PRD, Plan and Build", () => {
  show(makeIndex({
    features: [makeFeature({ reviews: { prd: [run("2"), run("1")], plan: [run("1")], code: [] } })],
  }));
  expect(row("Backlog").getAllByRole("cell").map((cell) => cell.textContent).slice(0, 5)).toEqual(
    ["", "2 reviews", "", "1 review", ""]);
});

it("shows stories finished, in review, and No plan yet", () => {
  const none = makeFeature().steps.map((step) => ({ ...step, state: "none" as const, path: null }));
  show(makeIndex({
    features: [
      makeFeature(),
      makeFeature({ id: "x", title: "Unplanned", steps: none, stories: null }),
      makeFeature({ id: "y", title: "Written", stories: null }),
      makeFeature({
        id: "z", title: "Finished",
        stories: { total: 3, finished: 3, inReview: 0, inProgress: 0, blocked: 0 },
      }),
    ],
  }));
  row("Backlog").getByText("5 of 11");
  row("Backlog").getByText("2 in review");
  row("Unplanned").getByText("No plan yet");
  // It has a plan, so "No plan yet" would be wrong.
  row("Written").getByText("No stories listed");
  row("Finished").getByText("3 of 3");
  expect(row("Finished").queryByText(/in review/)).toBeNull();
});

it("explains what to do when there are no features", () => {
  show(makeIndex({ features: [] }));
  screen.getByText(/No features yet/);
  screen.getByText("/research");
  screen.getByText("/prd");
  expect(screen.queryByRole("table")).toBeNull();
});

it("shows no start date for a folder without one", () => {
  show(makeIndex({ features: [makeFeature({ started: null })] }));
  expect(screen.queryByText(/Started/)).toBeNull();
});

it("starts at the top, also when the page before was scrolled", () => {
  const scrollTo = vi.fn();
  vi.stubGlobal("scrollTo", scrollTo);
  render(<MemoryRouter><HomePage index={makeIndex()} /></MemoryRouter>);
  expect(scrollTo).toHaveBeenCalledWith(0, 0);
});
