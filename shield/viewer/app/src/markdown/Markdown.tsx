import type { Element, Nodes, Root } from "hast";
import { toString } from "hast-util-to-string";
import type { Root as MarkdownRoot } from "mdast";
import {
  cloneElement, Fragment, isValidElement, useLayoutEffect, useState, type ComponentProps, type ReactElement,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import { Link } from "react-router-dom";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema, type Options as Schema } from "rehype-sanitize";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import { visit } from "unist-util-visit";
import { decodePart } from "../paths";
import { EXPLICIT_ID, headingAnchors, type Heading, type HeadingSource } from "./anchors";
import { keepKeys, type Block, type Keyed } from "./blocks";
import { docUrl, resolveLink } from "./links";
import { Mermaid } from "./Mermaid";

/** GitHub's rules, with less allowed. A document can hold HTML written by anyone. */
const SCHEMA: Schema = {
  ...defaultSchema,
  // These hold other addresses to load from.
  tagNames: defaultSchema.tagNames!.filter((name) => name !== "picture" && name !== "source"),
  attributes: {
    ...defaultSchema.attributes,
    a: [...defaultSchema.attributes!.a, "name"],
    img: ["src"],
    "*": ["align", "alt", "checked", "colSpan", "dir", "height", "id", "lang", "open", "rowSpan",
      "scope", "start", "title", "vAlign", "value", "width"],
  },
  // resolveImage checks the address of every image, and shows the ones it refuses.
  protocols: { ...defaultSchema.protocols, src: null },
  // Removed with what is in them. Of any other element, the text stays.
  strip: ["script", "style", "svg", "math", "iframe", "object", "noscript", "noembed", "noframes",
    "template", "title", "textarea", "select", "xmp"],
};

const BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "pre", "table", "tr", "blockquote",
  "hr", "details", "summary", "div", "dt", "dd"]);

/** Where a Markdown heading starts. It tells the headings apart from those in raw
 * HTML, which had no ids on the old site and get none here. */
type FoundHeading = HeadingSource & { offset: number | undefined };

function remarkFindHeadings({ found }: { found: FoundHeading[] }) {
  return (tree: MarkdownRoot) => visit(tree, "heading", (heading) => {
    let text = "", endsInCode = false;
    visit(heading, (node) => {
      if (node.type !== "text" && node.type !== "inlineCode") return;
      text += node.value;
      if (node.value.trim()) endsInCode = node.type === "inlineCode";
    });
    if (heading.depth <= 4) {
      found.push({ level: heading.depth, text, endsInCode, offset: heading.position?.start.offset });
    }
  });
}

function anchorHeading(node: Element, { id, aliases }: Heading, endsInCode?: boolean) {
  if (id) node.properties.id = id;
  if (!endsInCode) {
    let last: { value: string } | undefined;
    visit(node, "text", (text) => {
      if (text.value.trim()) last = text;
    });
    if (last) last.value = last.value.replace(EXPLICIT_ID, "");
  }
  node.children.unshift(...aliases.map((alias): Element =>
    ({ type: "element", tagName: "span", properties: { id: alias }, children: [] })));
}

/** Turns an element into a link to where href leads, or into plain text. */
function linkTo(node: Element, path: string, href: unknown) {
  const { type, to } = resolveLink(path, typeof href === "string" ? href : "");
  delete node.properties.href;
  node.tagName = type === "blocked" ? "span" : "a";
  if (type === "anchor") node.properties.href = docUrl(path, decodePart(to.slice(1)));
  else if (type === "document") node.properties.href = to;
  else if (type !== "blocked") {
    Object.assign(node.properties, { href: to, target: "_blank", rel: "noopener noreferrer" });
  }
}

/** A data: address can be as long as the image. */
const shorten = (address: string) => address.length > 100 ? `${address.slice(0, 100)}…` : address;

function resolveImage(node: Element, path: string, isInLink: boolean) {
  const { src, alt } = node.properties;
  const address = typeof src === "string" ? src : "";
  const { type, to } = resolveLink(path, address);
  if (type === "image") {
    node.properties.src = to;
    return;
  }
  // Nothing is fetched from another site, so the reader gets a link instead.
  node.properties = {};
  node.children = [{ type: "text", value: String(alt || to || shorten(address)) }];
  if (isInLink) node.tagName = "span";
  else linkTo(node, path, src);
}

/** Runs after sanitising, so what it adds is not taken away, and it sees only what
 * is allowed. Raw HTML ids are prefixed by then. */
function rehypeAddress({ path, found, headings }: { path: string; found: FoundHeading[]; headings: Heading[] }) {
  return (tree: Root) => {
    headings.push(...headingAnchors(found));
    const ids = new Set(headings.flatMap(({ id, aliases }) => [id, ...aliases]));

    const walk = (node: Nodes, isInLink: boolean) => {
      if (node.type === "element") {
        const { properties, tagName, position } = node;
        if (tagName === "a" && properties.name) {
          properties.id ??= properties.name; // <a name>, the old way to make an anchor
          delete properties.name;
        }
        if (typeof properties.id === "string") {
          if (ids.has(properties.id)) delete properties.id;
          else ids.add(properties.id);
        }
        if (position && BLOCKS.has(tagName)) properties.dataLine = position.start.line;
        if (tagName === "img") resolveImage(node, path, isInLink);
        else if (tagName === "a") linkTo(node, path, properties.href);
      }
      if ("children" in node) {
        const isLink = node.type === "element" && node.tagName === "a";
        node.children.forEach((child) => walk(child, isInLink || isLink));
      }
      const offset = node.position?.start.offset;
      if (node.type === "element" && /^h[1-4]$/.test(node.tagName) && offset !== undefined) {
        const index = found.findIndex((heading) => heading.offset === offset);
        if (index >= 0) anchorHeading(node, headings[index], found[index].endsInCode);
      }
    };
    walk(tree, false);
  };
}

/** Runs last. Lists the elements at the top level, in order. */
function rehypeFindBlocks({ blocks }: { blocks: Block[] }) {
  return (tree: Root, file: { toString(): string }) => {
    const text = String(file);
    for (const node of tree.children) {
      if (node.type !== "element") continue;
      const start = node.position?.start.offset, end = node.position?.end.offset;
      const source = start === undefined || end === undefined ? toString(node) : text.slice(start, end);
      blocks.push({ tag: node.tagName, source });
    }
  };
}

function DocumentLink({ node: _, href, ...props }: ComponentProps<"a"> & ExtraProps) {
  return props.target ? <a href={href} {...props} /> : <Link to={href!} {...props} />;
}

function Table({ node: _, ...props }: ComponentProps<"table"> & ExtraProps) {
  // Focusable, so that it can be scrolled with the keyboard.
  return (
    <div className="scroll-box" role="group" aria-label="Table" tabIndex={0}><table {...props} /></div>
  );
}

function Preformatted({ node, ...props }: ComponentProps<"pre"> & ExtraProps) {
  const code = node?.children[0];
  if (code?.type === "element" && /^language-mermaid$/i.test(String(code.properties.className))) {
    return <Mermaid source={toString(code)} line={node!.properties.dataLine as number} />;
  }
  return <pre role="group" aria-label="Code" tabIndex={0} {...props} />;
}

const COMPONENTS: Components = { a: DocumentLink, table: Table, pre: Preformatted };

interface Props {
  /** The document's path from the project root. Its links are relative to it. */
  path: string;
  text: string;
  /** Called with the headings of levels 1 to 4 whenever the document changes. */
  onHeadings?: (headings: Heading[]) => void;
}

interface Shown extends Keyed {
  path: string;
  text: string;
  content: ReactNode;
  headings: Heading[];
}

function read(path: string, text: string, previous?: Shown): Shown {
  const found: FoundHeading[] = [];
  const headings: Heading[] = [];
  const blocks: Block[] = [];
  // Called, not rendered: it has no hooks, and the headings are then known at once.
  const { props } = ReactMarkdown({
    children: text,
    // One tilde is only a tilde, as in "~5 min".
    remarkPlugins: [[remarkGfm, { singleTilde: false }], remarkFrontmatter, [remarkFindHeadings, { found }]],
    // Without a prefix, because the sanitiser adds the same one.
    remarkRehypeOptions: { clobberPrefix: "" },
    rehypePlugins: [rehypeRaw, [rehypeSanitize, SCHEMA], [rehypeAddress, { path, found, headings }],
      [rehypeFindBlocks, { blocks }]],
    components: COMPONENTS,
  }) as ReactElement<{ children?: ReactNode }>;
  const keyed = keepKeys(previous?.path === path ? previous : undefined, blocks);
  // Its own keys count the elements of each kind, so an added paragraph would move the
  // text of every later one to another element.
  let used = 0, key = -1, texts = 0;
  const content = [props.children].flat().map((child: ReactNode) => {
    if (isValidElement(child)) {
      key = keyed.blocks[used++].key;
      texts = 0;
      return cloneElement(child, { key });
    }
    // The space after a block. Without a key it would stay in its place in the list, and
    // React would take the blocks out and put them back around it.
    return <Fragment key={`${key} text ${texts++}`}>{child}</Fragment>;
  });
  return { ...keyed, path, text, content, headings };
}

export function Markdown({ path, text, onHeadings }: Props) {
  const [shown, setShown] = useState(() => read(path, text));
  // Set while rendering, which React allows for a component's own state.
  if (shown.path !== path || shown.text !== text) setShown(read(path, text, shown));
  const { content, headings } = shown;

  useLayoutEffect(() => onHeadings?.(headings), [headings, onHeadings]);
  return content;
}
