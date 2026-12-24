import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { Link, MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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

afterEach(() => void vi.restoreAllMocks());

/** What the pages below are told about their content. */
let isReady: boolean;
/** For each image, whether it has loaded or failed. */
let images: boolean[];
beforeEach(() => {
  isReady = true;
  images = [];
});

function Page() {
  const { pathname, hash } = useLocation();
  const root = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useArrive({ root, isReady, find: () => (hash ? screen.getByText("Heading") : undefined) });
  return (
    <div ref={root}>
      <p>{pathname}</p>
      {images.map((complete, i) => <img key={i} alt="" ref={(image) => {
        if (image) Object.defineProperty(image, "complete", { configurable: true, value: complete });
      }} />)}
      <details><summary>More</summary><h2>Heading</h2></details>
      <Link to="/b">Next</Link>
      <Link to="/c">Far</Link>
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

/** Leaves the page at 500 and opens it again, when it is not yet as long. */
function reload(address = "/a") {
  const first = open(address);
  read(500);
  first.unmount();
  window.scrollTo(0, 0);
  limit = 40;
  return open(address);
}
const show = (page: ReturnType<typeof open>) =>
  page.rerender(<MemoryRouter initialEntries={["/a"]}><Page /></MemoryRouter>);

it("returns there after a reload, once the page has grown enough", () => {
  isReady = false;
  reload();
  scrollEvent(); // At 40, the furthest there is. This must not be remembered.
  grow(300);
  expect(window.scrollY).toBe(300);
  grow(900);
  expect(window.scrollY).toBe(500);
  grow(1200);
  expect(window.scrollY).toBe(500);
});

it("lets the reader scroll while the page is still growing, and remembers that", () => {
  isReady = false;
  const second = reload();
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

it("gives up when everything is there and the page is too short, and never moves it later", () => {
  isReady = false;
  const page = reload();
  isReady = true;
  show(page);
  expect(window.scrollY).toBe(40);
  grow(900);
  expect(window.scrollY).toBe(40);
});

it("gives up at once when everything was there from the start", () => {
  reload();
  grow(900);
  expect(window.scrollY).toBe(40);
});

it("ends when the last diagram is drawn, even if that changes no size", async () => {
  const first = open();
  read(500);
  first.unmount();
  isReady = false;
  const page = open();
  const diagram = page.container.querySelector("p")!;
  diagram.setAttribute("aria-busy", "true");
  limit = 40;
  isReady = true;
  show(page);
  expect(resized.size).toBe(1);
  await act(async () => diagram.setAttribute("aria-busy", "false"));
  expect(resized.size).toBe(0);
});

it("opens the closed section around the target also when it returns to a place", () => {
  reload("/a#heading");
  expect(document.querySelector("details")!.open).toBe(true);
});

it("does not let the end of one visit switch on saving for the next", async () => {
  open();
  read(500);
  await press("Next");
  read(400);
  await press("Far");
  isReady = false;
  limit = 40;
  // By click(), without a pointer: that would end the first of these arrivals.
  act(() => screen.getByText("Back").click());
  act(() => screen.getByText("Back").click());
  scrollEvent(); // At 40. Must not be remembered.
  await press("Next");
  limit = 1000;
  await press("Back");
  expect(window.scrollY).toBe(500);
});

const finish = (image: Element, type: "load" | "error") => {
  Object.defineProperty(image, "complete", { configurable: true, value: true });
  act(() => void image.dispatchEvent(new Event(type))); // These events do not bubble.
};

it.each([["/a", 500], ["/a#heading", 70]])("waits at %s for images to load or fail", (address, place) => {
  images = [false, false];
  if (address === "/a") reload();
  else {
    limit = 40;
    open(address);
  }
  const [first, second] = document.querySelectorAll("img");
  finish(first, "error");
  scrollEvent(); // At 40. Must not be remembered.
  expect(window.scrollY).toBe(40);
  limit = 900;
  finish(second, "load");
  expect(window.scrollY).toBe(place);
  expect(resized.size).toBe(0);
});

it("waits no longer than 10 seconds", () => {
  vi.useFakeTimers();
  try {
    images = [false];
    reload();
    vi.advanceTimersByTime(9_999);
    grow(300);
    expect(window.scrollY).toBe(300);
    vi.advanceTimersByTime(1);
    grow(900);
    expect(window.scrollY).toBe(300);
    expect(resized.size).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
