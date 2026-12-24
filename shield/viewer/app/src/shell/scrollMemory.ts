import type { Location } from "react-router-dom";

type Address = Pick<Location, "key" | "pathname" | "search" | "hash">;

/** One name for each entry of the tab's history. The key alone is not enough: the
 * first page of every visit has the same one. */
const nameOf = ({ key, pathname, search, hash }: Address) => `scroll ${key} ${pathname}${search}${hash}`;

/** Runs action on the tab's own storage, which outlasts a reload. Without storage, or
 * when it is full, positions are not remembered and all else works. */
function tryStorage<T>(action: (storage: Storage) => T): T | undefined {
  try {
    return action(window.sessionStorage);
  } catch {
    return undefined;
  }
}

export function savePosition(address: Address): void {
  tryStorage((storage) => storage.setItem(nameOf(address), String(window.scrollY)));
}

/** Undefined if the reader has not scrolled there. */
export function savedPosition(address: Address): number | undefined {
  const saved = tryStorage((storage) => storage.getItem(nameOf(address)));
  return saved ? Number(saved) : undefined;
}

/** Call once, on loading. The browser would scroll a page back before its text has
 * been fetched and its diagrams drawn. The app does it instead, in useArrive. */
export function takeOverScrolling(): void {
  window.history.scrollRestoration = "manual";
  const [load] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  // Neither a reload nor Back: the reader followed a link here, or typed the address.
  if (load?.type === "navigate") {
    const { pathname, search, hash } = window.location;
    tryStorage((storage) => storage.removeItem(nameOf({ key: "default", pathname, search, hash })));
  }
}
