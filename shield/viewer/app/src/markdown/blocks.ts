/** A top-level block of a document. */
export interface Block {
  tag: string;
  /** What it says. Two blocks with the same source look the same. */
  source: string;
}

export interface Keyed {
  blocks: (Block & { key: number })[];
  /** How many keys have been given out. They are never used again. */
  used: number;
}

const isSame = (a: Block | undefined, b: Block | undefined) =>
  a !== undefined && b !== undefined && a.tag === b.tag && a.source === b.source;

/** The place of each block that has no equal, by its content. */
function placesOfUnique(blocks: Block[], from: number, to: number): Map<string, number> {
  const places = new Map<string, number>(), repeated = new Set<string>();
  for (let i = from; i < to; i += 1) {
    const content = `${blocks[i].tag} ${blocks[i].source}`;
    if (places.has(content)) repeated.add(content);
    places.set(content, i);
  }
  repeated.forEach((content) => places.delete(content));
  return places;
}

/** Gives each block a key for React. A block that is still there keeps its key, even
 * when others are added above it. So the browser keeps its element, and can keep the
 * reader's place by it. A block that was only edited keeps its key too. */
export function keepKeys(previous: Keyed | undefined, now: Block[]): Keyed {
  const old = previous?.blocks ?? [];
  let used = previous?.used ?? 0;
  /** For each block, which old one it was. */
  const was: (number | undefined)[] = now.map(() => undefined);

  // Most edits are in one place: all before it and all after it is as it was.
  let start = 0;
  while (isSame(old[start], now[start])) {
    was[start] = start;
    start += 1;
  }
  let oldEnd = old.length, end = now.length;
  while (oldEnd > start && end > start && isSame(old[oldEnd - 1], now[end - 1])) {
    oldEnd -= 1;
    end -= 1;
    was[end] = oldEnd;
  }
  // Between them, blocks that can be only one thing. A rule or an empty table can be
  // any of several, and a wrong guess would take the reader elsewhere.
  const oldPlaces = placesOfUnique(old, start, oldEnd);
  for (const [content, place] of placesOfUnique(now, start, end)) was[place] = oldPlaces.get(content);

  // What is left is new or edited. It is an edited one if it follows, or comes before,
  // the same block as that did.
  const taken = new Set(was);
  const pair = (i: number, candidate: number | undefined) => {
    if (was[i] !== undefined || candidate === undefined || taken.has(candidate)) return;
    if (old[candidate]?.tag !== now[i].tag) return;
    was[i] = candidate;
    taken.add(candidate);
  };
  const next = (place: number | undefined, step: number) => place === undefined ? undefined : place + step;
  for (let i = end - 1; i >= start; i -= 1) pair(i, next(i + 1 < now.length ? was[i + 1] : old.length, -1));
  for (let i = start; i < end; i += 1) pair(i, next(i > 0 ? was[i - 1] : -1, 1));

  const blocks = now.map((block, i) => {
    const place = was[i];
    return { ...block, key: place === undefined ? used++ : old[place].key };
  });
  return { blocks, used };
}
