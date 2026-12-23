// Where a search result's line matches, for showing it.

export interface Part {
  text: string;
  mark: boolean;
}

/** A line longer than this is cut down to the part around its first match. */
const LONGEST = 200;
/** How much of a cut line comes before that match. */
const BEFORE = 60;

/** As Python's casefold, which the server matches with: "ß" and "ss" are the same,
 * and a dotless i is not an i. */
const fold = (char: string) =>
  char === "ı" ? char : char.toLowerCase().toUpperCase().toLowerCase();

/** The parts of text that match, as [start, end] in text itself. Folding can change
 * a length, so each folded position remembers the character it came from. */
function matches(text: string, query: string): [number, number][] {
  const needle = Array.from(query.trim(), fold).join("");
  if (!needle) return [];
  let folded = "", at = 0;
  const starts: number[] = [], ends: number[] = [];
  for (const char of text) {
    const small = fold(char);
    for (let i = 0; i < small.length; i++) {
      starts.push(at);
      ends.push(at + char.length);
    }
    folded += small;
    at += char.length;
  }

  const found: [number, number][] = [];
  for (let i = folded.indexOf(needle); i >= 0; i = folded.indexOf(needle, i + needle.length)) {
    const start = starts[i], end = ends[i + needle.length - 1];
    const last = found.at(-1);
    // Two matches can touch, or share a character such as "ß".
    if (last && start <= last[1]) last[1] = end;
    else found.push([start, end]);
  }
  return found;
}

/** The second half of a character that takes two places. */
const isSecondHalf = (text: string, at: number) => /^[\uDC00-\uDFFF]/.test(text.charAt(at));

/** The line in parts, with the matches of query marked. A very long line is cut,
 * so that its first match is in view. */
export function excerpt(text: string, query: string): Part[] {
  const found = matches(text, query);
  let from = 0, to = text.length;
  if (text.length > LONGEST) {
    const [start, end] = found[0] ?? [0, 0];
    from = Math.max(0, start - BEFORE);
    to = Math.min(text.length, Math.max(from + LONGEST, end));
    if (isSecondHalf(text, from)) from--;
    if (isSecondHalf(text, to)) to++;
  }

  const parts: Part[] = [];
  const add = (start: number, end: number, mark: boolean) => {
    if (start < end) parts.push({ text: text.slice(start, end), mark });
  };
  if (from > 0) parts.push({ text: "…", mark: false });
  let done = from;
  for (const [start, end] of found) {
    if (start >= to) break;
    add(done, start, false);
    add(start, Math.min(end, to), true);
    done = Math.min(end, to);
  }
  add(done, to, false);
  if (to < text.length) parts.push({ text: "…", mark: false });
  return parts;
}
