import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Heading } from "./anchors";
import { docUrl } from "./links";

/** A heading this close to the top of the window has been reached. */
const REACHED_PX = 100;

function sectionInView(sections: Heading[]): string | undefined {
  const { scrollHeight } = document.documentElement;
  // The last sections can be too short to reach the top.
  const isAtEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= scrollHeight - 2;
  if (isAtEnd) return sections.at(-1)?.id;
  return sections.findLast(({ id }) => {
    const element = document.getElementById(id);
    return element && element.getBoundingClientRect().top <= REACHED_PX;
  })?.id;
}

/** Links to the sections of a document. On a narrow screen they are behind a button. */
export function Contents({ path, headings }: { path: string; headings: Heading[] }) {
  const sections = headings.filter(({ level, id }) => (level === 2 || level === 3) && id);
  const [current, setCurrent] = useState<string>();
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const listId = useId();

  useEffect(() => {
    const update = () => setCurrent(sectionInView(sections));
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [headings]);

  // Keeps the marked link in view when the list itself is long enough to scroll.
  useEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (!link) return;
    const box = nav.current!.getBoundingClientRect(), { top, bottom } = link.getBoundingClientRect();
    if (top < box.top) nav.current!.scrollTop -= box.top - top;
    else if (bottom > box.bottom) nav.current!.scrollTop += bottom - box.bottom;
  }, [current]);

  if (sections.length === 0) return null;
  return (
    <nav ref={nav} aria-label="Contents" className="contents">
      <button type="button" className="menu-button" aria-expanded={open} aria-controls={listId}
        onClick={() => setOpen(!open)}>
        Contents
      </button>
      <ul id={listId} className={open ? "open" : undefined}>
        {sections.map(({ level, text, id }) => (
          <li key={id} className={level === 3 ? "inner" : undefined}>
            <Link to={docUrl(path, id)} aria-current={id === current ? "location" : undefined}
              onClick={() => setOpen(false)}>
              {text || id}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
