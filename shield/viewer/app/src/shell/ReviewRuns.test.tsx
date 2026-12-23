import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import type { DocRef, ReviewRun } from "../api/types";
import { makeFeature } from "../test/fakes";
import { ReviewRuns } from "./ReviewRuns";

const DIR = "docs/shield/backlog-20260527/reviews";
const ref = (path: string, title: string): DocRef =>
  ({ path: `${DIR}/${path}`, title, kind: "review", format: "md" });
const run = (type: string, id: string, changes: Partial<ReviewRun> = {}): ReviewRun => ({
  id, date: id.slice(0, 10), run: Number(id.split("_")[1] ?? 1), verdict: null,
  summary: ref(`${type}/${id}/summary.md`, "summary"), enhanced: null, reports: [], other: [],
  ...changes,
});

const feature = makeFeature({
  reviews: {
    prd: [run("prd", "2026-05-27_2"), run("prd", "2026-05-27", { verdict: "Needs work, 2.69" })],
    plan: [
      // The server's order: an undated run first. Dated ones are shown before it.
      run("plan", "3-old", { date: null, run: 3, summary: null, reports: [ref("plan/3-old/detailed/sre.md", "sre")] }),
      run("plan", "2026-05-29", {
        verdict: "Ready, 3.49",
        enhanced: ref("plan/2026-05-29/enhanced-plan.md", "enhanced plan"),
        reports: [ref("plan/2026-05-29/detailed/agile-coach.md", "agile coach"),
          ref("plan/2026-05-29/detailed/sre.md", "sre")],
      }),
      run("plan", "2026-05-28", {
        summary: null, enhanced: ref("plan/2026-05-28/enhanced-plan.md", "enhanced plan"),
      }),
      run("plan", "2026-05-20", { summary: null, other: [ref("plan/2026-05-20/source-plan.md", "source plan")] }),
    ],
    code: [],
  },
});

const open = (path: string) => render(
  <MemoryRouter><ReviewRuns feature={feature} path={`${DIR}/${path}`} /></MemoryRouter>,
);
const group = (name: string) => screen.getByRole("list", { name });
const href = (name: string | RegExp) => screen.getByRole("link", { name }).getAttribute("href");

it("lists runs newest first with verdicts and marks the current one", () => {
  open("plan/2026-05-29/summary.md");
  expect(screen.getAllByRole("heading").map((heading) => heading.textContent))
    .toEqual(["Plan reviews", "PRD reviews"]);
  const names = (name: string) => [...group(name).children]
    .map((item) => item.querySelector(".run")!.textContent);
  expect(names("Plan reviews")).toEqual([
    "29 May 2026Ready, 3.49", "28 May 2026No verdict", "20 May 2026No verdict", "3-oldNo verdict",
  ]);
  expect(names("PRD reviews")).toEqual(["27 May 2026, run 2No verdict", "27 May 2026Needs work, 2.69"]);
  const current = document.querySelectorAll(".run[aria-current]");
  expect([...current].map((element) => element.textContent)).toEqual(["29 May 2026Ready, 3.49"]);
});

it("links every report in the current run and opens a run with no summary at its first report", () => {
  open("plan/2026-05-29/detailed/sre.md");
  const files = group("Files of this run");
  expect(within(files).getAllByRole("link").map((link) => link.textContent))
    .toEqual(["Summary", "Enhanced version", "Agile coach", "Sre"]);
  expect(within(files).getByRole("link", { name: "Sre" }).getAttribute("aria-current")).toBe("page");
  expect(href(/^29 May 2026/)).toBe(`/doc/${DIR}/plan/2026-05-29/summary.md`);
  expect(href(/^3-old/)).toBe(`/doc/${DIR}/plan/3-old/detailed/sre.md`);
  expect(href(/^28 May 2026/)).toBe(`/doc/${DIR}/plan/2026-05-28/enhanced-plan.md`);
  // Nothing to open: plain text.
  expect(screen.queryByRole("link", { name: /^20 May 2026/ })).toBeNull();
  screen.getByText("20 May 2026");
});

it("is behind a button on a narrow screen, and gives it the focus when a link closes the list", async () => {
  open("plan/2026-05-29/summary.md");
  const button = screen.getByRole("button", { name: "Reviews" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await userEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  await userEvent.click(screen.getByRole("link", { name: /^28 May/ }));
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(button);
});

it("closes on Escape, and gives the button the focus", async () => {
  open("plan/2026-05-29/summary.md");
  const button = screen.getByRole("button", { name: "Reviews" });
  await userEvent.click(button);
  screen.getByRole("link", { name: "Summary" }).focus();
  await userEvent.keyboard("{Escape}");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(button);
});

it("leaves the focus on a link when the list was not opened, as on a wide screen", async () => {
  open("plan/2026-05-29/summary.md");
  const link = screen.getByRole("link", { name: "Enhanced version" });
  await userEvent.click(link);
  expect(document.activeElement).toBe(link);
  await userEvent.keyboard("{Escape}");
  expect(document.activeElement).toBe(link);
});
