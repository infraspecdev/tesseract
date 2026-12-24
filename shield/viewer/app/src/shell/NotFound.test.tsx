import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { NotFound } from "./NotFound";

it("names the missing document", () => {
  render(<NotFound path="docs/shield/a b.md" />);
  screen.getByRole("heading", { level: 1, name: "a b.md was not found" });
  screen.getByText("docs/shield/a b.md");
  expect(document.title).toBe("a b.md was not found - Shield");
});

it("says that a page does not exist", () => {
  render(<NotFound />);
  screen.getByRole("heading", { level: 1, name: "Page not found" });
});
