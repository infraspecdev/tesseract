import { Link, useSearchParams } from "react-router-dom";
import { isAnswered, useApi } from "../api/client";
import type { Index, SearchAnswer, SearchResult } from "../api/types";
import { docUrl } from "../markdown/links";
import { count } from "../shell/count";
import { LoadFailedText } from "../shell/LoadFailed";
import { Rows } from "../shell/Rows";
import { Section } from "../shell/Section";
import { useArrive } from "../shell/useArrive";
import { excerpt } from "./searchMatch";
import { findNames, type Name } from "./searchNames";

/** The server does not search for less. */
const SHORTEST = 2;
/** So that the names do not push the text matches far down. */
const MOST_NAMES = 20;

function Names({ names }: { names: Name[] }) {
  if (names.length === 0) return null;
  const more = names.length - MOST_NAMES;
  return (
    <Section title="Names">
      <Rows rows={names.slice(0, MOST_NAMES)} />
      {more > 0 &&
        <p className="muted">{count(more, "more name matches", "more names match")}.</p>}
    </Section>
  );
}

/** The results by feature, then design docs and other files. The server sends them
 * in that order. */
function groups(index: Index, results: SearchResult[]) {
  const byKey = new Map<string, { title: string; folder: string; results: SearchResult[] }>();
  const root = index.docsDir === "." ? "" : `${index.docsDir}/`;
  for (const result of results) {
    const { feature, path } = result;
    const isDesign = index.designDocs.some((doc) => doc.path === path);
    const key = feature !== null ? `feature/${feature}` : isDesign ? "designs" : "other";
    let group = byKey.get(key);
    if (!group) {
      const title = feature !== null
        ? index.features.find((one) => one.id === feature)?.title ?? feature
        : isDesign ? "Design docs" : "Other files";
      group = { title, folder: feature !== null ? `${root}${feature}/` : "", results: [] };
      byKey.set(key, group);
    }
    group.results.push(result);
  }
  return [...byKey];
}

function Result({ result, folder, query, more }: {
  result: SearchResult; folder: string; query: string;
  /** How many more lines match, if this is the document's last result. */
  more: number | undefined;
}) {
  const { path, title, line, text } = result;
  return (
    <li>
      <Link to={`${docUrl(path)}?line=${line}`}>{title}, line {line}</Link>
      <span className="note">{path.startsWith(folder) ? path.slice(folder.length) : path}</span>
      {/* Text from the documents: React shows it as text, whatever it holds. */}
      <p>
        {excerpt(text, query).map((part, i) =>
          part.mark ? <mark key={i}>{part.text}</mark> : part.text)}
      </p>
      {more !== undefined &&
        <Link className="more" to={docUrl(path)}>
          {count(more, "more match", "more matches")} in this document
        </Link>}
    </li>
  );
}

export function SearchPage({ index }: { index: Index }) {
  const query = (useSearchParams()[0].get("q") ?? "").trim();
  // Holds an answer only for this query, never for the one before.
  const { data, error } = useApi<SearchAnswer>(
    `/api/search?q=${encodeURIComponent(query.toWellFormed())}`);
  const isShort = Array.from(query).length < SHORTEST;
  useArrive({ isReady: isShort || isAnswered({ data, error }) });

  const answer = isShort ? undefined : data;
  // The answer holds at most five lines of a document, and says how many it left out.
  const total = answer &&
    Object.values(answer.more).reduce((sum, more) => sum + more, answer.results.length);
  const names = isShort ? [] : findNames(index, query);
  const named = names.length > 0 ? count(names.length, "name") : "";
  const counted = [named, total ? count(total, "match", "matches") : ""].filter(Boolean).join(" and ");
  const status =
    isShort ? "Type at least two characters in the search box."
    : !answer ? (error ? "" : `Searching for “${query}”…`)
    : answer.truncated
      ? `${named && `${named} for “${query}”. `}Showing the first ${answer.results.length} matches`
    : counted ? `${counted} for “${query}”`
    : `No matches for “${query}”`;

  return (
    <div className="listing">
      <title>Search - Shield</title>
      <h1>Search</h1>
      {/* Always here, so that screen readers hear it change. */}
      <p className="muted" role="status">{status}</p>
      {!isShort && !answer && error && <LoadFailedText error={error} />}
      <Names names={names} />
      {answer && groups(index, answer.results).map(([key, group]) => (
        <Section key={key} title={group.title}>
          <ul className="results">
            {group.results.map((result, i) => (
              <Result key={`${result.path}:${result.line}`} result={result} folder={group.folder}
                query={query}
                more={group.results[i + 1]?.path === result.path ? undefined : answer.more[result.path]} />
            ))}
          </ul>
        </Section>
      ))}
    </div>
  );
}
