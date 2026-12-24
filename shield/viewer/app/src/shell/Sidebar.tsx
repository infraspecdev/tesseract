import {
  useEffect, useId, useRef, useState, type FocusEvent, type FormEvent, type KeyboardEvent as KeyPress,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useLiveStatus } from "../api/live";
import type { Index } from "../api/types";
import { encodePath, featureOf, pathSegments } from "../paths";

interface Item {
  title: string;
  to: string;
  /** "page" if it is the open page, "true" if the open page belongs to it. */
  current: "page" | "true" | undefined;
}

/** The sidebar's links, with the current one marked. */
function useItems(index: Index | undefined) {
  const { pathname } = useLocation();
  const [page, ...rest] = pathSegments(pathname);
  const document = page === "doc" ? rest.join("/") : undefined;
  const openFeature = page === "feature" ? rest[0]
    : index && document ? featureOf(index, document)?.id : undefined;
  const isOverview = page === "feature" && rest.length === 1;
  const inDesignDocs = index?.designDocs.some((doc) => doc.path === document);

  const mark = (isPage: boolean, isSection = false): Item["current"] =>
    isPage ? "page" : isSection ? "true" : undefined;
  return {
    main: [
      { title: "All features", to: "/", current: mark(pathname === "/") },
      { title: "Design docs", to: "/design-docs", current: mark(pathname === "/design-docs", inDesignDocs) },
    ],
    features: (index?.features ?? []).map(({ id, title }): Item => ({
      title, to: `/feature/${encodePath(id)}`, current: mark(isOverview && openFeature === id, openFeature === id),
    })),
    other: (index?.other ?? []).map(({ path, title }): Item => ({
      title, to: `/doc/${encodePath(path)}`, current: mark(document === path),
    })),
  };
}

function Items({ heading, items }: { heading?: string; items: Item[] }) {
  const headingId = useId();
  if (items.length === 0) return null;
  return (
    <div>
      {heading && <p id={headingId} className="menu-heading">{heading}</p>}
      <ul aria-labelledby={heading && headingId}>
        {items.map(({ title, to, current }) => (
          <li key={to}><Link to={to} aria-current={current}>{title}</Link></li>
        ))}
      </ul>
    </div>
  );
}

/** Where the reader types, so that the shortcut is theirs. */
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** Cmd+K or Ctrl+K goes to the search box from anywhere, and Escape there goes back.
 * Returns what the box needs for that. */
function useSearchShortcut(
  menuButton: RefObject<HTMLButtonElement | null>, setMenuOpen: (open: boolean) => void,
) {
  const box = useRef<HTMLInputElement>(null);
  // Set from the shortcut until the focus leaves the box.
  const trip = useRef<{ from: Element | null; openedMenu: boolean; leftAt?: number }>(undefined);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { key, metaKey, ctrlKey, altKey, shiftKey } = event;
      if (key.toLowerCase() !== "k" || !(metaKey || ctrlKey) || altKey || shiftKey) return;
      const input = box.current!;
      if (event.target !== input && (event.target as Element).closest(TYPING)) return;
      event.preventDefault();
      if (document.activeElement !== input) {
        const button = menuButton.current!;
        // The button shows only on a narrow screen.
        const openedMenu = getComputedStyle(button).display !== "none"
          && button.getAttribute("aria-expanded") === "false";
        const from = document.activeElement;
        const { scrollY } = window;
        // At once: a hidden box cannot take the focus.
        if (openedMenu) flushSync(() => setMenuOpen(true));
        input.focus();
        // On a narrow screen the box is at the top of the page, so this can scroll there.
        trip.current = { from, openedMenu, leftAt: window.scrollY === scrollY ? undefined : scrollY };
      }
      input.select();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return {
    ref: box,
    onKeyDown: (event: KeyPress<HTMLInputElement>) => {
      if (event.key !== "Escape" || !trip.current) return;
      const { from, openedMenu, leftAt } = trip.current;
      // Else the box would empty itself, and the menu would take the focus.
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.blur();
      // At once: the open menu pushes the page down.
      if (openedMenu) flushSync(() => setMenuOpen(false));
      (from as HTMLElement | null)?.focus({ preventScroll: true });
      if (leftAt !== undefined) window.scrollTo(0, leftAt);
    },
    onBlur: (event: FocusEvent) => {
      // It stays the active element when only the window loses the focus.
      if (document.activeElement !== event.target) trip.current = undefined;
    },
  };
}

function SearchBox({ shortcut }: { shortcut: ReturnType<typeof useSearchShortcut> }) {
  const query = useSearchParams()[0].get("q") ?? "";
  const [text, setText] = useState(query);
  const navigate = useNavigate();
  useEffect(() => setText(query), [query]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) navigate(`/search?q=${encodeURIComponent(text.trim())}`);
  };
  return (
    <form role="search" onSubmit={submit}>
      <input {...shortcut} type="search" aria-label="Search docs" placeholder="Search docs"
        aria-keyshortcuts="Meta+K Control+K" title="Search docs (Cmd+K or Ctrl+K)"
        value={text} onChange={(event) => setText(event.target.value)} />
    </form>
  );
}

function LiveLine({ docsDir }: { docsDir: string | undefined }) {
  const status = useLiveStatus();
  const folder = docsDir === "." ? "the docs folder" : docsDir;
  const text =
    status === "lost" ? "Not live"
    : status === "stale" ? "Not up to date"
    : status === "connecting" || !folder ? "Connecting…"
    : `Live. Watching ${folder}`;
  return <p className="live-line">{text}</p>;
}

/** On a narrow screen, everything but the name is behind the Menu button. */
export function Sidebar({ index }: { index: Index | undefined }) {
  const items = useItems(index);
  const { key } = useLocation();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Not a word: a heading "Menu" in a document gets the id "menu".
  const menuId = useId();
  const shortcut = useSearchShortcut(button, setOpen);

  // Focus goes to the button, because closing hides whatever had it.
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  useEffect(() => {
    if (open) close();
  }, [key]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && close();
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="sidebar">
      <div className="sidebar-top">
        <p className="brand">Shield</p>
        <button ref={button} type="button" className="menu-button"
          aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(!open)}>
          Menu
        </button>
      </div>
      <nav id={menuId} aria-label="Shield docs" className={open ? "menu open" : "menu"}>
        <SearchBox shortcut={shortcut} />
        <Items items={items.main} />
        <Items heading="Features" items={items.features} />
        <Items heading="Other files" items={items.other} />
        <LiveLine docsDir={index?.docsDir} />
      </nav>
    </div>
  );
}
