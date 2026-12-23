import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation } from "react-router-dom";
import { savedPosition, savePosition } from "./scrollMemory";

const READER_MOVES = ["wheel", "touchstart", "pointerdown", "keydown"];

const isDrawing = (root: HTMLElement) => root.querySelector('[aria-busy="true"]') !== null;

/** One stay at one entry of the history. */
interface Visit {
  /** Until then, where the page is says nothing about where the reader is. */
  hasArrived: boolean;
  /** Moves the page, and ends the arrival if nothing more is to come. */
  update: () => void;
}

/** Calls move now, and again whenever the page changes, until all of its content is
 * there. Then never again, whether or not the page got to where it should be: later
 * changes are not part of arriving. Stops as soon as the reader does anything. */
function arrive(visit: Visit, root: HTMLElement, isReady: () => boolean, move: () => void): () => void {
  const disconnect = () => {
    sizes.disconnect();
    drawings.disconnect();
    READER_MOVES.forEach((name) => window.removeEventListener(name, end));
    visit.update = () => {};
  };
  const end = () => {
    visit.hasArrived = true;
    disconnect();
  };
  visit.update = () => {
    move();
    if (isReady() && !isDrawing(root)) end();
  };
  const sizes = new ResizeObserver(() => visit.update());
  // The last drawing can be as large as what it replaces.
  const drawings = new MutationObserver(() => visit.update());
  sizes.observe(root);
  drawings.observe(root, { subtree: true, childList: true, attributeFilter: ["aria-busy"] });
  READER_MOVES.forEach((name) => window.addEventListener(name, end, { passive: true }));
  visit.update();
  return disconnect;
}

function openAround(target: HTMLElement) {
  for (let box = target.closest("details"); box; box = box.parentElement?.closest("details") ?? null) {
    box.open = true;
  }
}

interface Arrival {
  root?: RefObject<HTMLElement | null>;
  /** What the address points at. */
  find?: (root: HTMLElement) => HTMLElement | undefined;
  /** False while more content is still being loaded, other than diagrams. */
  isReady?: boolean;
}

/** On arriving at a page, goes to where the reader left it. On a first visit, goes to
 * what the address points at, or to the top. Once per visit, and not when the content
 * changes: the reader stays where they are. */
export function useArrive({ root: within, find, isReady = true }: Arrival = {}): void {
  const location = useLocation();
  const current = useRef<Visit>(undefined);
  const ready = useRef(isReady);

  // A layout effect, so that it ends with the page. The next page may be shorter, and
  // the browser then scrolls up: that is not the reader's place on this one.
  useLayoutEffect(() => {
    const visit: Visit = { hasArrived: false, update: () => {} };
    current.current = visit;
    const onScroll = () => {
      if (visit.hasArrived) savePosition(location);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.key]);

  useEffect(() => {
    ready.current = isReady;
    current.current!.update();
  }, [isReady]);

  useEffect(() => {
    const visit = current.current!;
    const root = within?.current ?? document.body;
    const saved = savedPosition(location);
    const target = find?.(root);
    if (target) openAround(target);
    if (saved !== undefined) {
      return arrive(visit, root, () => ready.current, () => window.scrollTo(0, saved));
    }
    if (target) {
      // As a followed link does, so that Tab goes on from here.
      if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
      target.focus({ preventScroll: true });
      return arrive(visit, root, () => ready.current, () => target.scrollIntoView());
    }
    window.scrollTo(0, 0);
    visit.hasArrived = true;
  }, [location.key]);
}
