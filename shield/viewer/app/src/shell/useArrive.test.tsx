import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { Link, MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { takeOverScrolling } from "./scrollMemory";
import { useArrive } from "./useArrive";

/** How far the page can scroll. It grows as text arrives and diagrams are drawn. */
let limit: number;
let resized: Set<() => void>;
const scrollEvent = () => act(() => void window.dispatchEvent(new Event("scroll")));
const grow = (to: number) => {
  limit = to;
  act(() => [...resized].forEach((callback) => callback()));
  scrollEvent();
};
const read = (position: number) => {
  window.dispatchEvent(new Event("wheel"));
  window.scrollTo(0, position);
  scrollEvent();
};

beforeEach(() => {
  sessionStorage.clear();
  limit = 1000;
  resized = new Set();
  vi.stubGlobal("scrollY", 0);
  vi.stubGlobal("scrollTo", (_x: number, y: number) => vi.stubGlobal("scrollY", Math.min(y, limit)));
  Element.prototype.scrollIntoView = () => vi.stubGlobal("scrollY", Math.min(70, limit));
  vi.stubGlobal("ResizeObserver", class {
    constructor(private callback: () => void) {}
    observe() {
      resized.add(this.callback);
    }
    disconnect() {
      resized.delete(this.callback);
    }
  });
});

function Page() {
  const { pathname, hash } = useLocation();
  const root = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useArrive({ root, find: () => (hash ? screen.getByText("Heading") : undefined) });
  return (
    <div ref={root}>
      <p>{pathname}</p>
      <h2>Heading</h2>
      <Link to="/b">Next</Link>
      <Link to="#heading">Jump</Link>
      <button onClick={() => navigate(-1)}>Back</button>
    </div>
  );
}
const open = (address = "/a") =>
  render(<MemoryRouter initialEntries={[address]}><Page /></MemoryRouter>);
const press = (name: string) => userEvent.click(screen.getByText(name));

it("goes back to where the reader was, and starts a new page at the top", async () => {
  open();
  read(500);
  await press("Next");
  expect(window.scrollY).toBe(0);
  read(30);
  await press("Back");
  expect(window.scrollY).toBe(500);
});

it("returns there after a reload, once the page has grown enough", () => {
  const first = open();
  read(500);
  first.unmount();
  window.scrollTo(0, 0);
  limit = 40;
  open();
  scrollEvent(); // At 40, the furthest there is. This must not be remembered.
  grow(300);
  expect(window.scrollY).toBe(300);
  grow(900);
  expect(window.scrollY).toBe(500);
  grow(1200);
  expect(window.scrollY).toBe(500);
});

it("lets the reader scroll while the page is still growing, and remembers that", () => {
  const first = open();
  read(500);
  first.unmount();
  limit = 40;
  const second = open();
  read(10);
  grow(900);
  expect(window.scrollY).toBe(10);
  second.unmount();
  open();
  expect(window.scrollY).toBe(10);
});

it("goes to the heading when a link to it is followed, and back to the reader's place", async () => {
  open();
  read(500);
  await press("Jump");
  expect(window.scrollY).toBe(70);
  scrollEvent();
  await press("Back");
  expect(window.scrollY).toBe(500);
});

it("goes to the heading again when the address is opened anew, not to the old place", () => {
  window.history.replaceState(null, "", "/a#heading");
  const first = open("/a#heading");
  read(500);
  first.unmount();
  const reload = open("/a#heading");
  expect(window.scrollY).toBe(500);
  reload.unmount();
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "navigate" } as never]);
  takeOverScrolling();
  open("/a#heading");
  expect(window.scrollY).toBe(70);
});

it("works without a place to remember", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  open();
  read(500);
  expect(window.scrollY).toBe(500);
});
