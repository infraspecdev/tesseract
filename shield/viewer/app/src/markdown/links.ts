import { encodePath, pathSegments } from "../paths";

export interface ResolvedLink {
  /** An "image" is an image file of the project. An image on another site is "external". */
  type: "anchor" | "document" | "image" | "external" | "blocked";
  /** The address to use. Empty if blocked. */
  to: string;
}

const BLOCKED: ResolvedLink = { type: "blocked", to: "" };
// The same as the server sends, in http_app.py.
const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;

export function docUrl(path: string, hash = ""): string {
  return `/doc/${encodePath(path)}${hash && `#${encodePath(hash)}`}`;
}

/** Where a link in the document at fromPath leads. The href can come from anyone:
 * only what is known to be safe gets an address. */
export function resolveLink(fromPath: string, href: string): ResolvedLink {
  // Browsers ignore control characters in places, so a scheme can hide behind them.
  const link = href.replace(/[\0-\x1f\x7f-\x9f]/g, "").trim();
  if (/^[^/?#]*:/.test(link)) {
    return /^(https?:\/\/|mailto:)/i.test(link) ? { type: "external", to: link } : BLOCKED;
  }
  if (link.startsWith("#")) return { type: "anchor", to: link };
  if (!link || /^[/\\]/.test(link)) return BLOCKED;

  const [, linkPath, query, hash] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(link)!;
  // Split again: a decoded %2F is a slash too, and must not hide a "..".
  const steps = pathSegments(linkPath).flatMap((segment) => segment.split("/"));
  const segments = fromPath.split("/");
  if (linkPath) segments.pop();
  for (const step of steps) {
    if (step === "..") {
      if (segments.pop() === undefined) return BLOCKED;
    } else if (step && step !== ".") {
      segments.push(step);
    }
  }
  if (segments.length === 0) return BLOCKED;

  const suffix = (query ?? "") + (hash ?? "");
  const path = segments.join("/");
  if (IMAGE.test(path)) return { type: "image", to: `/files/${encodePath(path)}${suffix}` };
  const feature = segments.at(-2);
  if (segments.at(-1) === "plan.json" && feature) {
    return { type: "document", to: `/feature/${encodePath(feature)}/plan${suffix}` };
  }
  return { type: "document", to: docUrl(path) + suffix };
}
