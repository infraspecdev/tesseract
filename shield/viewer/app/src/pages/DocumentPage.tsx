import { Component, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useApi } from "../api/client";
import type { DocumentText, Index } from "../api/types";
import type { Heading } from "../markdown/anchors";
import { Contents } from "../markdown/Contents";
import { Markdown } from "../markdown/Markdown";
import { decodePart, featureOf, pathSegments } from "../paths";
import { currentStep, FeatureHeader } from "../shell/FeatureHeader";
import { LoadFailed, Loading } from "../shell/LoadFailed";
import { NotFound } from "../shell/NotFound";
import { PlanTabs } from "../shell/PlanTabs";
import { ReviewRuns } from "../shell/ReviewRuns";
import { useArrive } from "../shell/useArrive";

const fileName = (path: string) => path.split("/").at(-1);

/** The element that #hash or ?line=N points at. Looks only inside the document. */
function findTarget(article: HTMLElement, hash: string, search: string): HTMLElement | undefined {
  if (hash.length > 1) {
    const id = decodePart(hash.slice(1));
    const elements = [...article.querySelectorAll<HTMLElement>("[id]")];
    const target = elements.find((element) => element.id === id)
      // Ids from raw HTML have this prefix.
      ?? elements.find((element) => element.id === `user-content-${id}`);
    return target?.closest<HTMLElement>("h1, h2, h3, h4") ?? target;
  }
  const line = Number(new URLSearchParams(search).get("line"));
  if (!line) return undefined;
  return [...article.querySelectorAll<HTMLElement>("[data-line]")]
    .findLast((element) => Number(element.dataset.line) <= line);
}

/** An HTML document, ready for a frame's srcdoc. There, "#x" would lead to this page's
 * address, not the document's own. Any other link would replace the document with an
 * error page, because the server lets nothing else into the frame: those become text. */
function framedHtml(text: string): string {
  const parsed = new DOMParser().parseFromString(text, "text/html");
  for (const link of parsed.querySelectorAll("a, area")) {
    const href = (link.getAttribute("href") ?? link.getAttribute("xlink:href") ?? "").trim();
    for (const name of ["href", "xlink:href", "target"]) link.removeAttribute(name);
    if (href.startsWith("#")) link.setAttribute("href", `about:srcdoc${href}`);
  }
  const { doctype, documentElement } = parsed;
  return (doctype ? new XMLSerializer().serializeToString(doctype) : "") + documentElement.outerHTML;
}

function HtmlFrame({ title, text }: { title: string; text: string }) {
  const html = useMemo(() => framedHtml(text), [text]);
  // The empty sandbox gives it no scripts, no forms and no access to this page.
  return <iframe title={title} sandbox="" srcDoc={html} />;
}

function DocumentBody({ document: { path, title, format, text } }: { document: DocumentText }) {
  const { hash, search } = useLocation();
  const article = useRef<HTMLElement>(null);
  const [headings, setHeadings] = useState<Heading[]>();

  const isMarkdown = format === "md";
  useArrive({
    root: article,
    find: (root) => findTarget(root, hash, search),
    // The title and the contents come with the headings, and take up space.
    isReady: !isMarkdown || headings !== undefined,
  });

  const ownTitle = isMarkdown ? headings?.find(({ level }) => level === 1)?.text : undefined;
  return (
    <div className="document">
      <title>{`${ownTitle || title} - Shield`}</title>
      {isMarkdown && headings && <Contents path={path} headings={headings} />}
      <article ref={article} className={isMarkdown ? undefined : "full-width"}>
        {(!isMarkdown || headings) && !ownTitle && <h1>{title}</h1>}
        {isMarkdown ? <Markdown path={path} text={text} onHeadings={setHeadings} />
          : format === "html" ? <HtmlFrame title={title} text={text} />
          : <pre role="group" aria-label={title} tabIndex={0}>{text}</pre>}
      </article>
    </div>
  );
}

/** Keeps one bad document from taking the whole app down. Tries again when it changes. */
class DocumentBoundary extends Component<
  { path: string; text: string; children: ReactNode }, { error?: Error }
> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(previous: { path: string; text: string }) {
    const { path, text } = this.props;
    if (this.state.error && (previous.path !== path || previous.text !== text)) {
      this.setState({ error: undefined });
    }
  }
  render() {
    const { path, children } = this.props;
    if (!this.state.error) return children;
    const title = `${fileName(path)} could not be shown`;
    return (
      <>
        <title>{`${title} - Shield`}</title>
        <h1>{title}</h1>
        <p>
          Something in <code>{path}</code> stopped the viewer from showing it:{" "}
          {this.state.error.message}
        </p>
      </>
    );
  }
}

function Document({ path }: { path: string }) {
  const { data, error } = useApi<DocumentText>(`/api/document?path=${encodeURIComponent(path)}`);
  if (error?.status === 404) return <NotFound path={path} />;
  if (data) {
    return (
      <DocumentBoundary path={path} text={data.text}>
        <DocumentBody document={data} />
      </DocumentBoundary>
    );
  }
  if (error) return <LoadFailed title={`${fileName(path)} could not be loaded`} error={error} />;
  return <Loading />;
}

export function DocumentPage({ index }: { index?: Index }) {
  const path = pathSegments(useLocation().pathname).slice(1).join("/");
  const feature = index && featureOf(index, path);
  const isPlanDocument = feature?.documents.some(
    (doc) => doc.path === path && doc.kind === "plan" && doc.format === "md");
  const isReview = feature !== undefined && currentStep(feature, path) === "reviews";
  return (
    <>
      {feature && <FeatureHeader feature={feature} current={currentStep(feature, path)} />}
      {feature && isPlanDocument && <PlanTabs feature={feature} />}
      <div className={isReview ? "review-layout" : undefined}>
        {isReview && <ReviewRuns feature={feature} path={path} />}
        {/* One box, also while the document is loading or cannot be shown. */}
        <div className={isReview ? "review-document" : undefined}>
          <Document path={path} />
        </div>
      </div>
    </>
  );
}
