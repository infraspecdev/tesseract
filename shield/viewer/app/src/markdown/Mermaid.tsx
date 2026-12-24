import {
  useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type RefObject,
} from "react";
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

  // Its own size, not the page's. document.css shrinks a wide one, and none is enlarged.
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

interface Drawn {
  svg: SVGSVGElement;
  isDark: boolean;
}

/** A drawing gets its own tree, so its styles and ids cannot meet the page's or
 * another diagram's. */
function Drawing({ svg, isDark, onClick }: Drawn & { onClick?: (event: MouseEvent) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const pressedAt = useRef({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const element = host.current!;
    (element.shadowRoot ?? element.attachShadow({ mode: "open" })).replaceChildren(svg);
  }, [svg]);
  // print.css turns a dark drawing light.
  return <div ref={host} className="drawing" data-dark={isDark || undefined}
    onMouseDown={({ clientX: x, clientY: y }) => { pressedAt.current = { x, y }; }}
    // A drag, such as over words to select them, ends in a click too.
    onClick={(event) => {
      const { x, y } = pressedAt.current;
      if (Math.hypot(event.clientX - x, event.clientY - y) < 5) onClick?.(event);
    }} />;
}

/** Whether the box is too narrow for the drawing's own size. */
function useIsShrunk(box: RefObject<HTMLElement | null>, svg: SVGSVGElement | undefined) {
  const [isShrunk, setIsShrunk] = useState(false);
  // A layout effect, so that the button is there from the start and does not move the page.
  useLayoutEffect(() => {
    if (!svg) return;
    const element = box.current!;
    // By more than a pixel: less is only rounding.
    const measure = () =>
      setIsShrunk(Number(svg.getAttribute("width")) > element.getBoundingClientRect().width + 1);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [svg]);
  return isShrunk;
}

/** The drawing at its own size, over the page. The page keeps its drawing: this is a copy. */
function FullSize({ svg, isDark, onClose }: Drawn & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pressed = useRef<EventTarget>(null);
  const copy = useMemo(() => svg.cloneNode(true) as SVGSVGElement, [svg]);
  useLayoutEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  const close = () => dialog.current!.close();
  return (
    <dialog ref={dialog} className="full-size" aria-label="Diagram" onClose={onClose}
      // The page's shortcuts would change the page behind.
      onKeyDown={(event) => event.stopPropagation()}
      // The backdrop counts as the dialog itself. A drag that began inside may end there.
      onMouseDown={(event) => { pressed.current = event.target; }}
      onClick={({ target }) => target === dialog.current && target === pressed.current && close()}>
      <div className="full-size-bar">
        <button type="button" className="diagram-button" onClick={close}>Close</button>
      </div>
      <div className="full-size-drawing" role="group" aria-label="Diagram at full size" tabIndex={0}>
        <Drawing svg={copy} isDark={isDark} />
      </div>
    </dialog>
  );
}

export function Mermaid({ source, line }: { source: string; line?: number }) {
  const isDark = useSyncExternalStore(watchTheme, () => darkQuery().matches);
  const [result, setResult] = useState<Drawn | { error: string }>();
  const drawn = result && "svg" in result ? result : undefined;
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const isShrunk = useIsShrunk(box, drawn?.svg);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let isLatest = true;
    draw(source, isDark).then(
      (svg) => isLatest && setResult({ svg, isDark }),
      (error) => {
        if (!isLatest) return;
        setResult({ error: error instanceof Error ? error.message : String(error) });
        setIsOpen(false); // Else it would open again once the diagram is mended.
      },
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

  const open = () => {
    // The dialog gives the focus back to what had it.
    button.current!.focus({ preventScroll: true });
    setIsOpen(true);
  };
  const openFromDrawing = ({ nativeEvent }: MouseEvent) => {
    const isLink = nativeEvent.composedPath().some((one) => one instanceof Element && one.matches("a[href]"));
    if (!isLink) open();
  };
  return (
    <>
      <div ref={box} className="diagram" role="group" aria-label="Diagram" aria-busy={!drawn}
        data-line={line} data-shrunk={isShrunk || undefined}>
        {drawn ? <Drawing {...drawn} onClick={isShrunk ? openFromDrawing : undefined} />
          : <p className="muted">Drawing the diagram…</p>}
      </div>
      {/* While it is open, the button stays for the focus to go back to. */}
      {drawn && (isShrunk || isOpen) && (
        <button ref={button} type="button" className="diagram-button" onClick={open}>View full size</button>
      )}
      {drawn && isOpen && <FullSize {...drawn} onClose={() => setIsOpen(false)} />}
    </>
  );
}
