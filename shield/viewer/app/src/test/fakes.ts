import { act } from "@testing-library/react";
import { vi } from "vitest";
import type { Feature, Index } from "../api/types";

/** Stands in for the browser's EventSource. Tests drive it by hand. */
export class FakeEventSource {
  static all: FakeEventSource[] = [];
  /** The streams that have not been closed. */
  static get open() {
    return FakeEventSource.all.filter((source) => !source.closed);
  }

  closed = false;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private changed: (() => void)[] = [];

  constructor(readonly url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(type: string, listener: () => void) {
    if (type === "change") this.changed.push(listener);
  }
  close() {
    this.closed = true;
  }

  connect() {
    act(() => this.onopen?.());
  }
  fail() {
    act(() => this.onerror?.());
  }
  change() {
    act(() => this.changed.forEach((listener) => listener()));
  }
}

export function useFakeEventSource() {
  FakeEventSource.all = [];
  vi.stubGlobal("EventSource", FakeEventSource);
}

/** Answers every fetch from answer(url), which may be a promise or throw. */
export function fakeFetch(answer: (url: string) => unknown) {
  const fetch = vi.fn(async (url: string) => {
    const body = await answer(url);
    return body instanceof Response ? body : Response.json(body);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

export function setTabHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}

export function makeFeature(changes: Partial<Feature> = {}): Feature {
  return {
    id: "backlog-20260527",
    title: "Backlog",
    started: "2026-05-27",
    steps: [
      { name: "research", state: "none", path: null },
      { name: "prd", state: "done", path: "docs/shield/backlog-20260527/prd.md" },
      { name: "trd", state: "done", path: "docs/shield/backlog-20260527/trd.md" },
      { name: "plan", state: "done", path: "docs/shield/backlog-20260527/plan.json" },
      { name: "build", state: "started", path: null },
    ],
    documents: [],
    other: [],
    reviews: { prd: [], plan: [], code: [] },
    stories: { total: 11, finished: 5, inReview: 2, inProgress: 0, blocked: 0 },
    ...changes,
  };
}

export function makeIndex(changes: Partial<Index> = {}): Index {
  return { docsDir: "docs/shield", features: [makeFeature()], designDocs: [], other: [], ...changes };
}

/** Stands in for the browser's dark theme setting. Returns how to change it. */
export function useFakeTheme(dark = false) {
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return dark;
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return (nowDark: boolean) => {
    dark = nowDark;
    act(() => listeners.forEach((listener) => listener()));
  };
}

/** Stands in for the layout, which jsdom does not have: every element is this wide.
 * Returns how to change that, as resizing the window does. */
export function useFakeWidth(width: number) {
  const observers = new Set<() => void>();
  vi.stubGlobal("ResizeObserver", class {
    constructor(private onResize: () => void) {}
    observe() {
      observers.add(this.onResize);
    }
    disconnect() {
      observers.delete(this.onResize);
    }
  });
  Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, width, 100);
  return (nowWidth: number) => {
    width = nowWidth;
    act(() => observers.forEach((onResize) => onResize()));
  };
}

/** Stands in for the parts of a modal dialog that jsdom does not have. */
export function useFakeDialog() {
  let before: Element | null = null;
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      before = document.activeElement;
      this.open = true;
      this.querySelector("button")!.focus();
    },
    close(this: HTMLDialogElement) {
      this.open = false;
      (before as HTMLElement | null)?.focus();
      this.dispatchEvent(new Event("close"));
    },
  });
}
