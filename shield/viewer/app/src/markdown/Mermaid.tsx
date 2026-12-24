import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { resolveLink } from "./links";

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");
function watchTheme(onChange: () => void) {
  const query = darkQuery();
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Mermaid's settings, with the colours of the page. */
function settings(darkMode: boolean) {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(`--${name}`).trim();
  const [ground, chrome, ink, muted, outline, tint] =
    ["ground", "chrome", "ink", "muted", "outline", "tint"].map(token);
  const fontFamily = token("sans");
  return {
    startOnLoad: false,
    securityLevel: "strict" as const,
    // What a diagram's own settings may not change. dompurifyConfig, for one, would
    // let it switch off the cleaning of its labels.
    secure: ["secure", "securityLevel", "startOnLoad", "maxTextSize", "maxEdges", "dompurifyConfig",
      "htmlLabels", "arrowMarkerAbsolute", "logLevel", "theme", "themeCSS", "themeVariables",
      "fontFamily", "altFontFamily"],
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    fontFamily,
    theme: "base" as const,
    themeVariables: {
      darkMode, fontFamily, fontSize: "15px", background: ground,
      primaryColor: tint, primaryTextColor: ink, primaryBorderColor: outline,
      secondaryColor: chrome, tertiaryColor: chrome, lineColor: muted, textColor: ink,
      mainBkg: ground, nodeBkg: ground, nodeBorder: outline, clusterBkg: chrome, clusterBorder: outline,
      edgeLabelBackground: ground, titleColor: ink,
      actorBkg: ground, actorBorder: outline, actorLineColor: outline, signalColor: muted,
      signalTextColor: ink, labelBoxBkgColor: ground, labelBoxBorderColor: outline,
      noteBkgColor: tint, noteTextColor: ink, noteBorderColor: outline,
    },
  };
}

const LOADS = /@import|\\|image-set\(|url\((?!\s*["']?#)/i;
// As Mermaid finds them. It draws formulas as HTML, which is not allowed here, so they
// would vanish or show as markup.
const FORMULA = /\$\$.*\$\$/;

/** Mermaid cleans its drawings too. This does not rely on that: nothing that can
 * run or fetch is left, whatever the kind of diagram. */
function cleanDrawing(markup: string): SVGSVGElement {
  const template = document.createElement("template"); // inert: nothing in it loads
  template.innerHTML = markup;
  const svg = template.content.querySelector("svg");
  if (!svg) throw new Error("The diagram is empty.");

  svg.querySelectorAll("script, foreignObject, image, feImage, animate, set").forEach((e) => e.remove());
  for (const element of [svg, ...svg.querySelectorAll("*")]) {
    if (element.localName === "style" && LOADS.test(element.textContent!)) element.remove();
    const href = element.getAttribute("href") ?? element.getAttribute("xlink:href");
    for (const { name, value } of [...element.attributes]) {
      if (/^on|href$/i.test(name) || LOADS.test(value)) element.removeAttribute(name);
    }
    if (href?.startsWith("#")) {
      element.setAttribute("href", href);
    } else if (href && element.localName === "a" && resolveLink("", href).type === "external") {
      element.setAttribute("href", href);
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noopener noreferrer");
    }
  }

  // Mermaid makes the boxes behind the labels of lines half see-through, so the line
  // runs through the words.
  const style = document.createElement("style");
  style.textContent = ".edgeLabel rect { opacity: 1 !important }";
  svg.prepend(style);

  svg.setAttribute("part", "drawing"); // for print.css

  // Its own size, not the page's, so that a wide one scrolls and stays readable.
  const [, , width, height] = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/);
  if (width && height) {
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    svg.style.maxWidth = "";
  }
  return svg;
}

let drawings = 0;

async function draw(source: string, darkMode: boolean): Promise<SVGSVGElement> {
  if (FORMULA.test(source)) throw new Error("Formulas ($$…$$) in diagrams are not supported.");
  const { default: mermaid } = await import("mermaid");
  const config = settings(darkMode);
  // Text is measured to size the boxes, so its font has to be there first.
  await document.fonts?.load(`15px ${config.fontFamily}`, source);
  mermaid.initialize(config);
  // Mermaid needs a place in the page to measure in. With its own, nothing is left
  // behind when it fails.
  const workspace = document.createElement("div");
  workspace.className = "diagram-workspace";
  document.body.append(workspace);
  try {
    const { svg } = await mermaid.render(`diagram-${++drawings}`, source, workspace);
    return cleanDrawing(svg);
  } finally {
    workspace.remove();
  }
}

/** A drawing gets its own tree, so its styles and ids cannot meet the page's or
 * another diagram's. */
function Drawing({ svg, isDark }: { svg: SVGSVGElement; isDark: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = host.current!;
    (element.shadowRoot ?? element.attachShadow({ mode: "open" })).replaceChildren(svg);
  }, [svg]);
  // print.css turns a dark drawing light.
  return <div ref={host} className="drawing" data-dark={isDark || undefined} />;
}

export function Mermaid({ source, line }: { source: string; line?: number }) {
  const isDark = useSyncExternalStore(watchTheme, () => darkQuery().matches);
  const [result, setResult] = useState<{ svg: SVGSVGElement; isDark: boolean } | { error: string }>();

  useEffect(() => {
    let isLatest = true;
    draw(source, isDark).then(
      (svg) => isLatest && setResult({ svg, isDark }),
      (error) => isLatest && setResult({ error: error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      isLatest = false;
    };
  }, [source, isDark]);

  if (result && "error" in result) {
    return (
      <div className="diagram-error" data-line={line}>
        <p>This diagram could not be drawn.</p>
        <pre role="group" aria-label="Error" tabIndex={0}>{result.error}</pre>
        <pre role="group" aria-label="Diagram source" tabIndex={0}><code>{source}</code></pre>
      </div>
    );
  }
  return (
    <div className="scroll-box diagram" role="group" aria-label="Diagram" tabIndex={0}
      aria-busy={!result} data-line={line}>
      {result ? <Drawing svg={result.svg} isDark={result.isDark} /> : <p className="muted">Drawing the diagram…</p>}
    </div>
  );
}
