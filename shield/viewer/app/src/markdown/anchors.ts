export interface Heading {
  level: 1 | 2 | 3 | 4;
  text: string;
  /** Empty if the text has nothing to make one from. */
  id: string;
  /** Other ids that lead here, so that links saved from the old site still work. */
  aliases: string[];
}

export interface HeadingSource {
  level: number;
  /** The text without formatting, as written: not trimmed, and with any {#id}. */
  text: string;
  /** Then a {#id} at the end is an example, not an id. */
  endsInCode?: boolean;
}

export const EXPLICIT_ID = /\s*\{#([^\s{}]+)\}\s*$/;

// The rule of markdown-it-py, which made the old site.
const oldSlug = (text: string) =>
  text.toLowerCase().replaceAll(" ", "-").replace(/[^\p{L}\p{N}_\u4e00-\u9fff\- ]/gu, "");

/** base-1, base-2, …: the first that is free. */
function withSuffix(base: string, taken: Set<string>): string {
  let suffix = 1;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

/** The ids of the headings of one document, for levels 1 to 4. All ids and aliases
 * are different from each other. */
export function headingAnchors(headings: HeadingSource[]): Heading[] {
  const oldIds = new Set<string>();
  const found = headings.filter(({ level }) => level <= 4).map(({ level, text, endsInCode }) => {
    const slug = oldSlug(text);
    const oldId = slug && oldIds.has(slug) ? withSuffix(slug, oldIds) : slug;
    oldIds.add(oldId);
    const explicit = endsInCode ? undefined : EXPLICIT_ID.exec(text)?.[1];
    const shown = explicit ? text.replace(EXPLICIT_ID, "") : text;
    return { level, text: shown.trim().replace(/\s+/g, " "), base: explicit ?? slug, explicit, oldId };
  });

  // In order of claim: explicit ids, then old ids, then what needs a new suffix,
  // then aliases. So no id depends on something further down that matters less.
  const taken = new Set<string>();
  const claim = (id: string | undefined) => {
    if (!id || taken.has(id)) return "";
    taken.add(id);
    return id;
  };
  const ids = found.map(({ explicit }) => claim(explicit));
  found.forEach(({ explicit, oldId }, i) => {
    if (!explicit) ids[i] = claim(oldId);
  });
  found.forEach(({ base }, i) => {
    if (base && !ids[i]) ids[i] = claim(withSuffix(base, taken));
  });
  return found.map(({ level, text, explicit, oldId }, i) => ({
    level: level as Heading["level"],
    text,
    id: ids[i],
    aliases: explicit && claim(oldId) ? [oldId] : [],
  }));
}
