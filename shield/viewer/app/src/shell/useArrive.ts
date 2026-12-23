import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation } from "react-router-dom";
import { savedPosition, savePosition } from "./scrollMemory";

const READER_MOVES = ["wheel", "touchstart", "pointerdown", "keydown"];

const isDrawing = (root: HTMLElement) => root.querySelector('[aria-busy="true"]') !== null;

/** Calls move now, and again whenever the page changes size, until hasArrived. Stops
 * as soon as the reader does anything. Then calls onEnd. Returns how to stop. */
function keepMoving({ root, move, hasArrived, onEnd }: {
  root: HTMLElement; move: () => void; hasArrived: () => boolean; onEnd: () => void;
}): () => void {
  move();
  if (hasArrived()) {
    onEnd();
    return () => {};
  }
  const observer = new ResizeObserver(() => {
    move();
    if (hasArrived()) stop();
  });
  const stop = () => {
    observer.disconnect();
    READER_MOVES.forEach((name) => window.removeEventListener(name, stop));
    onEnd();
  };
  observer.observe(root);
  READER_MOVES.forEach((name) => window.addEventListener(name, stop, { passive: true }));
  return stop;
}

function showTarget(target: HTMLElement) {
  for (let box = target.closest("details"); box; box = box.parentElement?.closest("details") ?? null) {
    box.open = true;
  }
  // As a followed link does, so that Tab goes on from here.
  if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

/** On arriving at a page, goes to where the reader left it. On a first visit, goes to
 * what the address points at, or to the top. Once per visit, and not when the content
 * changes: the reader stays where they are. */
export function useArrive(within?: {
  root: RefObject<HTMLElement | null>;
  find: (root: HTMLElement) => HTMLElement | undefined;
}): void {
  const location = useLocation();
  const isArriving = useRef(true);

  // A layout effect, so that it ends with the page. The next page may be shorter, and
  // the browser then scrolls up: that is not the reader's place on this one.
  useLayoutEffect(() => {
    isArriving.current = true;
    const onScroll = () => {
      if (!isArriving.current) savePosition(location);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.key]);

  useEffect(() => {
    const root = within?.root.current ?? document.body;
    const onEnd = () => {
      isArriving.current = false;
    };
    const saved = savedPosition(location);
    if (saved !== undefined) {
      return keepMoving({
        root, onEnd,
        move: () => window.scrollTo(0, saved),
        // Until then the page may still be too short.
        hasArrived: () => !isDrawing(root) && Math.abs(window.scrollY - saved) < 2,
      });
    }
    const target = within?.find(root);
    if (target) {
      showTarget(target);
      return keepMoving({
        root, onEnd, move: () => target.scrollIntoView(), hasArrived: () => !isDrawing(root),
      });
    }
    window.scrollTo(0, 0);
    onEnd();
  }, [location.key]);
}
