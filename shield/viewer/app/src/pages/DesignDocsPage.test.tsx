import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { makeIndex } from "../test/fakes";
import { DesignDocsPage } from "./DesignDocsPage";

it("lists design docs, or explains how to make one", () => {
  vi.stubGlobal("scrollTo", vi.fn());
  const page = (designDocs = makeIndex().designDocs) => (
    <MemoryRouter><DesignDocsPage index={makeIndex({ designDocs })} /></MemoryRouter>
  );
  const view = render(page());
  expect(document.title).toBe("Design docs - Shield");
  expect(view.container.textContent).toContain(
    "No design docs yet. /lld and /implement write them to docs/lld.");

  view.rerender(page([{ path: "docs/lld/a #1.md", title: "a #1", kind: "lld", format: "md" }]));
  expect(screen.getByRole("link", { name: "a #1" }).getAttribute("href"))
    .toBe("/doc/docs/lld/a%20%231.md");
  screen.getByText("docs/lld/a #1.md");
  expect(screen.queryByText(/No design docs yet/)).toBeNull();
});
