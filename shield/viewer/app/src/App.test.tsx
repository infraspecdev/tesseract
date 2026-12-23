import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import { App } from "./App";
import { FakeEventSource, fakeFetch, makeIndex, useFakeEventSource } from "./test/fakes";

beforeEach(useFakeEventSource);
const open = (address: string) => {
  window.history.replaceState(null, "", address);
  render(<App />);
};

it.each([
  ["/", "All features"],
  ["/feature/a%20%231", "Feature"],
  ["/feature/a%20%231/plan", "Plan"],
  ["/doc/docs/shield/100%25%20%231.md", "Document"],
  ["/design-docs", "Design docs"],
  ["/search?q=x", "Search"],
  ["/nothing/here", "Page not found"],
])("opens %s", async (address, heading) => {
  fakeFetch(() => makeIndex());
  open(address);
  await screen.findByRole("heading", { level: 1, name: heading });
  expect(document.title).toBe(`${heading} - Shield`);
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
