import { useEffect, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const READER_MOVES = ["wheel", "touchstart", "pointerdown", "keydown"];

/** Scrolls to the target, and keeps it in place while diagrams above it are still
 * being drawn. Stops as soon as the reader does anything. Returns how to stop. */
function goTo(target: HTMLElement, root: HTMLElement): () => void {
  for (let box = target.closest("details"); box; box = box.parentElement?.closest("details") ?? null) {
    box.open = true;
  }
  target.scrollIntoView();
  // As a followed link does, so that Tab goes on from here.
  if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });

  const isDrawing = () => root.querySelector('[aria-busy="true"]') !== null;
  if (!isDrawing()) return () => {};
  const observer = new ResizeObserver(() => {
    target.scrollIntoView();
    if (!isDrawing()) stop();
  });
  const stop = () => {
    observer.disconnect();
    READER_MOVES.forEach((name) => window.removeEventListener(name, stop));
  };
  observer.observe(root);
  READER_MOVES.forEach((name) => window.addEventListener(name, stop, { passive: true }));
  return stop;
}

/** On arriving at a page, goes to what the address points at, or to the top. Once
 * per visit, and not when the content changes: the reader stays where they are. */
export function useArrive(within?: {
  root: RefObject<HTMLElement | null>;
  find: (root: HTMLElement) => HTMLElement | undefined;
}): void {
  const { key } = useLocation();
  const isReturning = useNavigationType() === "POP";
  useEffect(() => {
    const root = within?.root.current;
    const target = root && within.find(root);
    if (target) return goTo(target, root);
    // When going back or reloading, the browser puts the page where it was.
    if (!isReturning) window.scrollTo(0, 0);
  }, [key]);
}
