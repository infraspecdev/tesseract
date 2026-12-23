import { useEffect, useId, useRef, useState, type FormEvent } from "react";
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

function SearchBox() {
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
      <input type="search" aria-label="Search docs" placeholder="Search docs"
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
        <SearchBox />
        <Items items={items.main} />
        <Items heading="Features" items={items.features} />
        <Items heading="Other files" items={items.other} />
        <LiveLine docsDir={index?.docsDir} />
      </nav>
    </div>
  );
}
