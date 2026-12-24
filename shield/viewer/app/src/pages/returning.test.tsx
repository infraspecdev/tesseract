import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { LiveProvider } from "../api/live";
import type { Index } from "../api/types";
import { FakeEventSource, fakeFetch, makeFeature, makeIndex, useFakeEventSource } from "../test/fakes";
import { FeaturePage } from "./FeaturePage";
import { PlanPage } from "./PlanPage";
import { SearchPage } from "./SearchPage";

/** How far the page can scroll. */
let limit: number;
beforeEach(() => {
  useFakeEventSource();
  sessionStorage.clear();
  limit = 40;
  vi.stubGlobal("scrollY", 0);
  vi.stubGlobal("scrollTo", (_x: number, y: number) => vi.stubGlobal("scrollY", Math.min(y, limit)));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});

const index = makeIndex({
  features: [makeFeature({
    documents: [{
      path: "docs/shield/backlog-20260527/plan.json", title: "Plan", kind: "plan_json", format: "json",
    }],
  })],
});
const plan = { plan: {}, error: null };
const pages: [string, (props: { index: Index }) => React.ReactNode, object][] = [
  ["/feature/backlog-20260527/plan", PlanPage, plan],
  ["/feature/backlog-20260527", FeaturePage, plan],
  ["/search?q=text", SearchPage, { results: [], more: {}, truncated: false }],
];

/** Opens a page that the reader had left at 500. Its data comes from answer. */
async function returnTo(address: string, Page: (typeof pages)[0][1], answer: () => unknown) {
  sessionStorage.setItem(`scroll default ${address}`, "500");
  fakeFetch(answer);
  render(
    <MemoryRouter initialEntries={[address]}>
      <LiveProvider><Page index={index} /></LiveProvider>
    </MemoryRouter>,
  );
  await screen.findByText(/answered with an error/);
  expect(window.scrollY).toBe(40);
  limit = 900;
}

it.each(pages)("%s still goes to the reader's place when loading works the second time", async (address, Page, data) => {
  await returnTo(address, Page, () => new Response("", { status: 500 }));
  fakeFetch(() => data);
  FakeEventSource.open[0].change();
  await act(async () => {});
  expect(screen.queryByText(/answered with an error/)).toBeNull();
  expect(window.scrollY).toBe(500);
});
