import type { Feature, Index } from "./api/types";

/** Encodes each segment of a path for use in an address. Names can hold spaces,
 * `#`, `%` and any other character. */
export function encodePath(path: string): string {
  // A name that is not valid Unicode would otherwise make encodeURIComponent throw.
  return path.toWellFormed().split("/").map(encodeURIComponent).join("/");
}

/** The decoded segments of an address: the opposite of encodePath. Use this, not
 * the router's params, which turn a `%2F` in a name into a slash. */
export function pathSegments(pathname: string): string[] {
  return pathname.split("/").filter(Boolean).map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment; // typed by hand, with a stray %
    }
  });
}

/** The feature whose folder holds this document. */
export function featureOf(index: Index, path: string): Feature | undefined {
  const folder = index.docsDir === "." ? "" : `${index.docsDir}/`;
  return index.features.find((feature) => path.startsWith(`${folder}${feature.id}/`));
}
