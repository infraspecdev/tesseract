import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import mermaid, { type RenderResult } from "mermaid";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { useFakeDialog, useFakeTheme, useFakeWidth } from "../test/fakes";
import { Markdown } from "./Markdown";

// Spied on, not mocked: Vitest hands out the real module when a mocked one is
// imported twice at the same time.
const initialize = vi.spyOn(mermaid, "initialize");
const draw = vi.spyOn(mermaid, "render");

const svg = (id: string, inside: string) =>
  `<svg id="${id}" width="100%" style="max-width: 640px;" viewBox="0 0 640 200">${inside}</svg>`;

let setDark: (dark: boolean) => void;
let setWidth: (width: number) => void;
beforeEach(() => {
  setDark = useFakeTheme();
  setWidth = useFakeWidth(720);
  useFakeDialog();
  initialize.mockReset().mockReturnValue();
  draw.mockReset().mockImplementation(async (id, source) =>
    ({ svg: svg(id, `<text>${source.trim()}</text>`) }));
});
const page = (text: string) => <MemoryRouter><Markdown path="a.md" text={text} /></MemoryRouter>;
const block = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\`\n\n`;
const drawings = () => [...document.querySelectorAll(".diagram .drawing")].map((host) => host.shadowRoot?.querySelector("svg"));
const drawn = () => drawings().map((drawing) => drawing?.querySelector("text")?.textContent);

it("draws a mermaid block with strict security and the current theme", async () => {
  render(page(block("flowchart LR")));
  await waitFor(() => expect(drawn()).toEqual(["flowchart LR"]));
  const config = initialize.mock.lastCall![0];
  expect(config).toMatchObject({
    securityLevel: "strict", startOnLoad: false, htmlLabels: false, flowchart: { htmlLabels: false },
    themeVariables: { darkMode: false },
  });
  // A diagram can carry its own settings. It must not loosen these.
  expect(config.secure).toEqual(expect.arrayContaining(
    ["secure", "securityLevel", "dompurifyConfig", "htmlLabels", "themeCSS", "themeVariables"]));
  // Its own size is what it is never drawn larger than. document.css shrinks a wide one.
  expect(drawings()[0]!.getAttribute("width")).toBe("640");
  expect(drawings()[0]!.style.maxWidth).toBe("");

  setDark(true);
  await waitFor(() => expect(initialize.mock.lastCall![0]).toMatchObject({ themeVariables: { darkMode: true } }));
  expect(draw).toHaveBeenCalledTimes(2);
});

it("gives each diagram its own id", async () => {
  render(page(block("one") + block("two")));
  await waitFor(() => expect(drawn()).toEqual(["one", "two"]));
  expect(new Set(draw.mock.calls.map(([id]) => id)).size).toBe(2);
});

it("does not let a late drawing replace a newer one", async () => {
  const finish: Record<string, () => void> = {};
  draw.mockImplementation((id, source) => new Promise<RenderResult>((resolve) => {
    finish[source.trim()] = () => resolve({ svg: svg(id, `<text>${source.trim()}</text>`) });
  }));
  const { rerender } = render(page(block("old")));
  await waitFor(() => expect(finish).toHaveProperty("old"));
  rerender(page(block("new")));
  await waitFor(() => expect(finish).toHaveProperty("new"));
  await act(async () => finish.new());
  await act(async () => finish.old());
  expect(drawn()).toEqual(["new"]);
});

it("shows the error and the source when a diagram does not parse, and renders the rest", async () => {
  draw.mockImplementation(async (id, source) => {
    if (source.startsWith("broken")) throw new Error("Parse error on line 1");
    return { svg: svg(id, "<text>fine</text>") };
  });
  const { rerender } = render(page(block("broken <b>") + "after\n\n" + block("ok")));
  await screen.findByText("Parse error on line 1");
  screen.getByText("broken <b>");
  screen.getByText("after");
  await waitFor(() => expect(drawn()).toEqual(["fine"]));
  // Nothing of the failed attempt stays in the page.
  expect(document.querySelector(".diagram-workspace")).toBeNull();

  rerender(page(block("mended") + "after\n\n" + block("ok")));
  await waitFor(() => expect(drawn()).toEqual(["fine", "fine"]));
  expect(screen.queryByText("Parse error on line 1")).toBeNull();
});

it("says that formulas are not supported, and shows the source", async () => {
  render(page(block("sequenceDiagram\n  A->>B: $$x^2$$") + block("flowchart LR\n  A[costs $5] --> B[$6]")));
  await screen.findByText("Formulas ($$…$$) in diagrams are not supported.");
  screen.getByText("This diagram could not be drawn.");
  screen.getByText(/A->>B: \$\$x\^2\$\$/);
  await waitFor(() => expect(drawn()).toHaveLength(1));
  expect(draw).toHaveBeenCalledTimes(1);
});

it("removes anything in a drawing that could run or load something", async () => {
  draw.mockImplementation(async (id) => ({
    svg: svg(id, `
      <style>.a { fill: url("#here") }</style><style>@import "https://evil.example";</style>
      <style>.b { fill: url( 'https://evil.example') }</style><style>.d { fill: image-set("https://evil.example" 1x) }</style><style>.c { fill: u\\72l(https://evil.example) }</style>
      <script>alert(1)</script><image href="https://evil.example"/><use href="https://evil.example#x"/>
      <foreignObject><img src="https://evil.example" onerror="alert(1)"></foreignObject>
      <a href="javascript:alert(1)" onclick="alert(1)"><text>bad</text></a>
      <a xlink:href="https://example.com/x"><text>good</text></a>
      <rect style="fill: url(https://evil.example)"/><rect style="fill: -webkit-image-set('https://evil.example' 1x)"/><path marker-end="url(#arrow)"/>`),
  }));
  render(page(block("x")));
  await waitFor(() => expect(drawings()[0]).toBeTruthy());
  const drawing = drawings()[0]!;
  expect(drawing.outerHTML).not.toMatch(/evil|alert|onclick|onerror/);
  expect(drawing.querySelectorAll("script, image, foreignObject, img")).toHaveLength(0);
  expect(drawing.textContent).toContain('url("#here")');
  expect(drawing.querySelector("path")!.getAttribute("marker-end")).toBe("url(#arrow)");
  const [bad, good] = drawing.querySelectorAll("a");
  expect(bad.getAttributeNames()).toEqual([]);
  expect([good.getAttribute("href"), good.getAttribute("target"), good.getAttribute("rel")]).toEqual(
    ["https://example.com/x", "_blank", "noopener noreferrer"]);
});

const button = () => screen.queryByRole("button", { name: "View full size" });
const dialog = () => screen.queryByRole("dialog", { name: "Diagram" });
/** The words of the drawing in the dialog. */
const inFullSize = () =>
  dialog()?.querySelector(".drawing")!.shadowRoot!.querySelector("text")!.textContent;
const clickOn = (selector: string) =>
  fireEvent.click(drawings()[0]!.querySelector(selector)!, { composed: true });
/** Shows a diagram that is 640 wide in a column of 300. */
async function showShrunk(source = "wide") {
  setWidth(300);
  const shown = render(page(block(source)));
  await waitFor(() => expect(drawn()).toEqual([source]));
  return shown;
}

it("offers the full size only while the diagram is shrunk", async () => {
  render(page(block("wide")));
  await waitFor(() => expect(drawn()).toEqual(["wide"]));
  expect(button()).toBeNull();
  clickOn("text");
  expect(dialog()).toBeNull();

  setWidth(639);
  expect(button()).toBeNull(); // A pixel less is nothing to see.
  setWidth(300);
  expect(button()).not.toBeNull();
  expect(document.querySelector(".diagram")!.hasAttribute("data-shrunk")).toBe(true);
  setWidth(720);
  expect(button()).toBeNull();
  expect(document.querySelector(".diagram")!.hasAttribute("data-shrunk")).toBe(false);
});

it("offers it as soon as the diagram is drawn, not after a resize", async () => {
  await showShrunk();
  expect(button()).not.toBeNull();
  // It does not scroll, so it is no stop for the keyboard.
  expect(screen.getByRole("group", { name: "Diagram" }).hasAttribute("tabindex")).toBe(false);
});

it("opens at full size from the button, and gives the focus back", async () => {
  await showShrunk();
  expect(dialog()).toBeNull();
  button()!.focus();
  fireEvent.click(button()!);
  expect(inFullSize()).toBe("wide");
  expect(drawn()).toEqual(["wide"]); // The page keeps its own.
  expect(dialog()!.closest(".diagram")).toBeNull();
  expect(screen.getByRole("group", { name: "Diagram at full size" }).tabIndex).toBe(0);

  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(button());
});

it("opens from a click on the drawing, and closes from a click beside the dialog", async () => {
  await showShrunk();
  clickOn("text");
  expect(inFullSize()).toBe("wide");

  const inside = screen.getByRole("group", { name: "Diagram at full size" });
  fireEvent.mouseDown(inside);
  fireEvent.click(inside);
  expect(dialog()).not.toBeNull();
  // The end of a drag that began inside, such as a selection.
  fireEvent.mouseDown(inside);
  fireEvent.click(dialog()!);
  expect(dialog()).not.toBeNull();
  fireEvent.mouseDown(dialog()!);
  fireEvent.click(dialog()!);
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(button());
});

it("does not open from a link in the drawing, or at the end of a drag", async () => {
  draw.mockImplementation(async (id) => ({
    svg: svg(id, '<a href="https://example.com/x"><text>link</text></a><rect/>'),
  }));
  setWidth(300);
  render(page(block("x")));
  await waitFor(() => expect(drawn()).toEqual(["link"]));
  clickOn("a text");
  expect(dialog()).toBeNull();

  // Browsers do not agree on what is selected in a shadow root, so only the drag counts.
  const press = (clientX: number) =>
    fireEvent.mouseDown(drawings()[0]!.querySelector("rect")!, { composed: true, clientX });
  press(40);
  clickOn("rect");
  expect(dialog()).toBeNull();
  press(2); // A hand is not that steady.
  clickOn("rect");
  expect(dialog()).not.toBeNull();
});

it("stays open when the diagram fits after all, until the reader closes it", async () => {
  await showShrunk();
  fireEvent.click(button()!);
  setWidth(720);
  expect(inFullSize()).toBe("wide");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(dialog()).toBeNull();
  expect(button()).toBeNull();
});

it("shows a changed diagram at full size, and goes away when that cannot be drawn", async () => {
  draw.mockImplementation(async (id, source) => {
    if (source.startsWith("broken")) throw new Error("Parse error on line 1");
    return { svg: svg(id, `<text>${source.trim()}</text>`) };
  });
  const { rerender } = await showShrunk("old");
  fireEvent.click(button()!);
  const before = dialog();
  rerender(page(block("new")));
  await waitFor(() => expect(inFullSize()).toBe("new"));
  expect(dialog()).toBe(before);

  const old = dialog()!.querySelector(".drawing")!.shadowRoot!.querySelector("svg");
  setDark(true);
  await waitFor(() =>
    expect(dialog()!.querySelector(".drawing")!.shadowRoot!.querySelector("svg")).not.toBe(old));

  rerender(page(block("broken")));
  await screen.findByText("Parse error on line 1");
  expect(dialog()).toBeNull();
  // Mended, it does not open again by itself.
  rerender(page(block("mended")));
  await waitFor(() => expect(drawn()).toEqual(["mended"]));
  expect(button()).not.toBeNull();
  expect(dialog()).toBeNull();
});
