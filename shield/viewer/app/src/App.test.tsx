import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { FakeEventSource, fakeFetch, makeFeature, makeIndex, useFakeEventSource } from "./test/fakes";

beforeEach(useFakeEventSource);
afterEach(() => void vi.useRealTimers());
const open = (address: string) => {
  window.history.replaceState(null, "", address);
  render(<App />);
};

it.each([
  ["/", "All features"],
  ["/feature/a%20%231", "Overview", "A #1 overview"],
  ["/feature/a%20%231/plan", "Plan", "A #1 plan"],
  ["/doc/docs/shield/100%25%20%231.md", "100% #1"],
  ["/design-docs", "Design docs"],
  ["/search?q=x", "Search"],
  ["/nothing/here", "Page not found"],
])("opens %s", async (address, heading, title = heading) => {
  fakeFetch((url) => url.startsWith("/api/document")
    ? { path: "docs/shield/100% #1.md", title: "100% #1", kind: "other", format: "md", text: "Text" }
    : url.startsWith("/api/plan") ? { plan: null, error: null }
    : url.startsWith("/api/search") ? { results: [], truncated: false }
    : makeIndex({ features: [makeFeature({ id: "a #1", title: "A #1" })] }));
  vi.stubGlobal("scrollTo", vi.fn());
  open(address);
  await screen.findByRole("heading", { level: 1, name: heading });
  expect(document.title).toBe(`${title} - Shield`);
});

it("says what failed when the first load fails, and shows the page once it works", async () => {
  fakeFetch(() => new Response("", { status: 500 }));
  open("/");
  await screen.findByRole("heading", { level: 1, name: "The docs could not be loaded" });
  screen.getByText(/The viewer answered with an error \(500\)\./);

  fakeFetch(() => makeIndex());
  FakeEventSource.open[0].change();
  await screen.findByRole("heading", { level: 1, name: "All features" });
});

it("does not say it is live while the first load is failing, and recovers by itself", async () => {
  vi.useFakeTimers();
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  fakeFetch(() => new Response("", { status: 500 }));
  open("/");
  FakeEventSource.open[0].connect();
  await wait(0);
  screen.getByRole("heading", { name: "The docs could not be loaded" });
  expect(screen.queryByText(/^Live/)).toBeNull();

  fakeFetch(() => makeIndex());
  await wait(5000);
  screen.getByRole("heading", { name: "All features" });
  screen.getByText("Live. Watching docs/shield");
});

it("says so when the latest docs could not be loaded, keeps the old ones, and recovers by itself", async () => {
  vi.useFakeTimers();
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const message = "The latest docs could not be loaded, so this page may be out of date. Trying again.";
  fakeFetch(() => makeIndex());
  open("/");
  FakeEventSource.open[0].connect();
  await wait(0);
  screen.getByText("Live. Watching docs/shield");

  fakeFetch(() => new Response("", { status: 500 }));
  FakeEventSource.open[0].change();
  await wait(0);
  screen.getByText(message);
  screen.getByText("Not up to date");
  screen.getByRole("table");
  expect(screen.queryByText(/^Live/)).toBeNull();

  // One message at a time: that the viewer has stopped explains the other.
  FakeEventSource.open[0].fail();
  screen.getByText(/^Not live\. The viewer has stopped/);
  expect(screen.queryByText(message)).toBeNull();
  await wait(2000);
  FakeEventSource.open[0].connect();
  await wait(0);
  screen.getByText(message);

  fakeFetch(() => makeIndex());
  await wait(5000);
  expect(screen.queryByText(message)).toBeNull();
  screen.getByText("Live. Watching docs/shield");
});
