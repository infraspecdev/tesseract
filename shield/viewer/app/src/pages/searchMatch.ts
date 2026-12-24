// Where a search result's line matches, for showing it.

export interface Part {
  text: string;
  mark: boolean;
}

/** A line longer than this is cut down to the part around its first match. */
const LONGEST = 200;
/** How much of a cut line comes before that match. */
const BEFORE = 60;
/** How far a cut moves to fall between two words. */
const REACH = 20;

/** As Python's casefold, which the server matches with: "ß" and "ss" are the same,
 * and a dotless i is not an i. */
const fold = (char: string) =>
  char === "ı" ? char : char.toLowerCase().toUpperCase().toLowerCase();

const folded = (text: string) => Array.from(text, fold).join("");

/** Whether query is in text, as one phrase. */
export const matches = (text: string, query: string): boolean =>
  folded(text).includes(folded(query.trim()));

/** The parts of text that match, as [start, end] in text itself. Folding can change
 * a length, so each folded position remembers the character it came from. */
function places(text: string, query: string): [number, number][] {
  const needle = folded(query.trim());
  if (!needle) return [];
  let haystack = "", at = 0;
  const starts: number[] = [], ends: number[] = [];
  for (const char of text) {
    const small = fold(char);
    for (let i = 0; i < small.length; i++) {
      starts.push(at);
      ends.push(at + char.length);
    }
    haystack += small;
    at += char.length;
  }

  const found: [number, number][] = [];
  // From the next position on, so that matches which overlap are found too.
  for (let i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) {
    const start = starts[i], end = ends[i + needle.length - 1];
    const last = found.at(-1);
    // Matches can touch or overlap.
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else found.push([start, end]);
  }
  return found;
}

/** The second half of a character that takes two places. */
const isSecondHalf = (text: string, at: number) => /^[\uDC00-\uDFFF]/.test(text.charAt(at));

const isSpace = (text: string, at: number) => /\s/.test(text.charAt(at));

/** Where the shown part starts: at a word near from, but not after latest. */
function cutStart(text: string, from: number, latest: number): number {
  if (from === 0) return 0;
  const startsWord = (at: number) => isSpace(text, at - 1) && !isSpace(text, at);
  for (let at = from; at <= Math.min(from + REACH, latest); at++) if (startsWord(at)) return at;
  for (let at = from - 1; at >= Math.max(from - REACH, 0); at--) if (startsWord(at)) return at;
  return isSecondHalf(text, from) ? from - 1 : from;
}

/** Where it ends: after a word near to, but not before earliest. */
function cutEnd(text: string, to: number, earliest: number): number {
  if (to === text.length) return to;
  const endsWord = (at: number) => isSpace(text, at) && !isSpace(text, at - 1);
  for (let at = to; at >= Math.max(to - REACH, earliest); at--) if (endsWord(at)) return at;
  for (let at = to + 1; at <= Math.min(to + REACH, text.length); at++) if (endsWord(at)) return at;
  return isSecondHalf(text, to) ? to + 1 : to;
}

/** The line in parts, with the matches of query marked. A very long line is cut,
 * so that its first match is in view. */
export function excerpt(text: string, query: string): Part[] {
  const found = places(text, query);
  let from = 0, to = text.length;
  if (text.length > LONGEST) {
    const [start, end] = found[0] ?? [0, 0];
    // Near the end of the line, more of what comes before fits.
    const wanted = Math.max(0, Math.min(start - BEFORE, text.length - LONGEST));
    from = cutStart(text, wanted, start);
    to = cutEnd(text, Math.min(text.length, Math.max(wanted + LONGEST, end)), end);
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
