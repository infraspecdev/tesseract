import { appendFile, cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { EXAMPLE, expect, test, type Viewer } from "./viewer";

const BACKLOG = "docs/shield/backlog-20260527";
const TRD = `/doc/${BACKLOG}/trd.md`;
// It has eight diagrams, so its height changes long after its text is there.
const LONG = "/doc/docs/shield/skill-change-amplification-20260617/trd.md";
const HTML_PLAN = "input-validation-and-auth-20260320";

const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { name });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
/** How far the element is from the top of the window. */
const top = (element: Locator) => element.evaluate((one) => one.getBoundingClientRect().top);

/** Waits until every diagram on the page has been drawn. */
async function allDrawn(page: Page) {
  await expect(page.locator(".drawing svg").first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator(".diagram-error")).toHaveCount(0);
}

/** At the top of the window, and still there once the diagrams above it are drawn. */
async function expectAtTop(page: Page, element: Locator) {
  await expect(element).toBeInViewport();
  await allDrawn(page);
  await expect.poll(async () => Math.abs(await top(element))).toBeLessThan(120);
}

/** What the reader sees at the top of the window. */
const topBlock = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll<HTMLElement>("article [data-line]")]
    .find((one) => one.getBoundingClientRect().top >= 0)?.dataset.line);

/** Adds a feature whose plan is only an HTML file. */
const addHtmlPlan = (viewer: Viewer) =>
  cp(path.join(EXAMPLE, HTML_PLAN), viewer.file(`docs/shield/${HTML_PLAN}`), { recursive: true });

/** Makes that file try to run scripts. */
async function addScripts(viewer: Viewer) {
  const plan = viewer.file(`docs/shield/${HTML_PLAN}/plan/1-input-validation-and-auth/plan.html`);
  const attack = "document.body.insertAdjacentHTML('beforeend', '<p>The script ran</p>')";
  const html = await readFile(plan, "utf8");
  expect(html).toContain("</body>");
  await writeFile(plan, html.replace("</body>",
    `<script>${attack}</script><img src="data:," onerror="${attack}"></body>`));
}

async function openHtmlPlan(page: Page, viewer: Viewer) {
  await page.goto(`${viewer.url}/feature/${HTML_PLAN}`);
  await page.getByRole("navigation", { name: /^Steps of/ }).getByRole("link", { name: /^Plan/ }).click();
  const plan = page.frameLocator("iframe");
  await expect(plan.getByRole("heading", { level: 1 })).toBeVisible();
  return plan;
}

test("home, feature, TRD with a drawn diagram, and an in-page heading link", async ({ page, viewer }) => {
  await page.goto(viewer.url);
  await expect(heading(page, "All features")).toBeVisible();
  await page.getByRole("table").getByRole("link", { name: "Backlog" }).click();
  await expect(page).toHaveURL(/\/feature\/backlog-20260527$/);
  await page.getByRole("navigation", { name: "Steps of Backlog" }).getByRole("link", { name: /^TRD/ }).click();
  await expect(page).toHaveURL(viewer.url + TRD);
  await expect(heading(page, "TRD — Shield Backlog")).toBeVisible();

  await allDrawn(page);
  // Drawn with words in boxes, not an empty picture.
  await expect(page.locator(".drawing svg text", { hasText: /\w/ }).first()).toBeVisible();
  expect((await page.locator(".drawing svg").first().boundingBox())!.height).toBeGreaterThan(50);

  await page.getByRole("navigation", { name: "Contents" }).getByRole("link", { name: /Cross-Cutting/ }).click();
  await expect(page).toHaveURL(/#cross-cutting-concerns$/);
  await expectAtTop(page, heading(page, /Cross-Cutting Concerns/));
});

test("a story's design link opens the TRD at that section", async ({ page, viewer }) => {
  await page.goto(`${viewer.url}/feature/backlog-20260527/plan`);
  const story = page.locator("details.story", { hasText: "EPIC-1-S1" }).first();
  await story.locator("summary").click();
  await story.getByRole("link", { name: /APIs Involved/ }).click();
  await expect(page).toHaveURL(`${viewer.url}${TRD}#apis-involved`);
  await expectAtTop(page, heading(page, /APIs Involved/));
});

test("the stories page links to plan.json itself, also when it is broken", async ({ page, viewer }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${viewer.url}/feature/backlog-20260527/plan`);
  const link = page.getByRole("link", { name: "View plan.json" });
  await link.click();
  await expect(page.getByRole("group", { name: "Plan" })).toContainText('"epics"');

  await writeFile(viewer.file(`${BACKLOG}/plan.json`), "{ broken");
  await page.goBack();
  await expect(page.getByText(/plan\.json is not valid JSON/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await link.click();
  await expect(page.getByRole("group", { name: "Plan" })).toHaveText("{ broken");
});

test("search opens the matching line", async ({ page, viewer }) => {
  const lines = Array.from({ length: 200 }, (_, i) => `Paragraph ${i + 1}.\n`);
  lines[149] = "The quokka lives here.\n";
  await writeFile(viewer.file("docs/shield/animals & plants #1.md"), lines.join("\n"));

  await page.goto(viewer.url);
  await page.getByRole("searchbox", { name: "Search docs" }).fill("quokka");
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 match for “quokka”")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: /line 299/ }).click();
  await expect(page).toHaveURL(/\?line=299$/);
  const match = page.getByText("The quokka lives here.");
  await expect(match).toBeInViewport();
  expect(Math.abs(await top(match))).toBeLessThan(120);
});

test("an edit on disk appears without a reload and keeps the scroll position", async ({ page, viewer }) => {
  await page.goto(viewer.url + TRD);
  await allDrawn(page);
  await expect(page.getByText("Live. Watching docs/shield")).toBeVisible();
  await page.evaluate(() => Object.assign(window, { isSamePage: true }));
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 3000);
  await expect.poll(() => scrollY(page)).toBe(3000);

  const file = viewer.file(`${BACKLOG}/trd.md`);
  await appendFile(file, "\n\nAdded while it was open.\n");
  await expect(page.getByText("Added while it was open.")).toBeAttached();
  await allDrawn(page);
  expect(await scrollY(page)).toBe(3000);

  // Text above the reader moves the text they are reading down the page, not out of view.
  const line = await topBlock(page);
  const reading = await page.locator(`article [data-line="${line}"]`).first().elementHandle();
  const text = await reading!.evaluate((one) => one.textContent);
  const before = await reading!.evaluate((one) => one.getBoundingClientRect().top);
  const added = Array.from({ length: 40 }, (_, i) => `Added above, ${i + 1}.`).join("\n\n");
  await writeFile(file, (await readFile(file, "utf8")).replace("\n## §2 ", `\n${added}\n\n---\n\n## §2 `));
  await expect(page.getByText("Added above, 40.")).toBeAttached();
  await allDrawn(page);
  const now = () => page.evaluate((wanted) =>
    [...document.querySelectorAll("article [data-line]")]
      .find((one) => one.textContent === wanted)?.getBoundingClientRect().top, text);
  await expect.poll(async () => Math.abs((await now())! - before)).toBeLessThan(5);
  expect(await scrollY(page)).toBeGreaterThan(4000);
  expect(await page.evaluate(() => "isSamePage" in window)).toBe(true);
});

test("eight tabs all load", async ({ context, viewer }) => {
  // Playwright treats every tab as visible. A browser hides the ones in the background.
  const hide = (page: Page) => page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const tabs: Page[] = [];
  for (let i = 0; i < 8; i += 1) {
    if (i > 0) await hide(tabs[i - 1]);
    const page = await context.newPage();
    tabs.push(page);
    await page.goto(viewer.url + TRD);
    await expect(heading(page, "TRD — Shield Backlog")).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("Live. Watching docs/shield")).toBeVisible();
  }
});

test("an HTML-only plan shows, and its script does not run", async ({ page, viewer }) => {
  await addHtmlPlan(viewer);
  await addScripts(viewer);
  const { problems } = record(page.context());
  const plan = await openHtmlPlan(page, viewer);
  // The browser refused it: it was not just missing or slow.
  await expect.poll(() => problems.join("\n")).toMatch(/Blocked script execution/);
  await expect(plan.getByText("The script ran")).toHaveCount(0);
  await expect(page.getByText("The script ran")).toHaveCount(0);
});

/** Notes every request of every page, also the ones the policy blocks, and every
 * error and policy message in the console. */
function record(context: BrowserContext) {
  const requests: string[] = [], problems: string[] = [];
  context.on("request", (request) => requests.push(request.url()));
  context.on("console", (message) => {
    if (message.type() === "error" || /content security policy/i.test(message.text())) {
      problems.push(message.text());
    }
  });
  context.on("weberror", (error) => problems.push(String(error.error())));
  return { requests, problems };
}

test("no request leaves 127.0.0.1 and the console has no CSP errors", async ({ context, page, viewer }) => {
  await addHtmlPlan(viewer);
  const { requests, problems } = record(context);
  const visit = async (address: string, title: string | RegExp) => {
    await page.goto(viewer.url + address);
    await expect(heading(page, title).first()).toBeVisible();
  };
  await visit("/", "All features");
  await visit("/feature/backlog-20260527", "Overview");
  await visit("/feature/backlog-20260527/plan", "Plan");
  // Mermaid is large, so it is loaded only for a document with a diagram.
  const scripts = () => new Set(requests.filter((url) => url.endsWith(".js")));
  expect(scripts().size).toBe(2);
  await visit(TRD, "TRD — Shield Backlog");
  await allDrawn(page);
  expect([...scripts()].join("\n")).toContain("/mermaid");
  await visit(LONG, /TRD/);
  await allDrawn(page);
  await visit(`/doc/${BACKLOG}/reviews/prd/2026-05-27/enhanced-prd.md`, /PRD/);
  await allDrawn(page);
  await visit("/design-docs", "Design docs");
  await visit("/search?q=backlog", "Search");
  await expect(page.getByRole("main").getByRole("link", { name: /, line \d+/ }).first()).toBeVisible();
  await openHtmlPlan(page, viewer);

  expect(problems).toEqual([]);
  expect(requests.length).toBeGreaterThan(30);
  expect(requests.filter((url) => !url.startsWith(`${viewer.url}/`))).toEqual([]);

  // The recorder would have noticed: both kinds of attempt, though the policy stops them.
  await page.evaluate(() => {
    new Image().src = "https://example.invalid/image";
    void fetch("https://example.invalid/fetch").catch(() => {});
  });
  await expect.poll(() => requests).toContain("https://example.invalid/image");
  await expect.poll(() => problems.join("\n")).toContain("https://example.invalid/fetch");
});

/** Presses Tab until the element has the focus, and checks that it shows. */
async function tabTo(page: Page, element: Locator) {
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    if (await element.evaluate((one) => one === document.activeElement)) {
      await expect(element).toBeInViewport();
      expect(await element.evaluate((one) => getComputedStyle(one).outlineStyle)).not.toBe("none");
      return;
    }
  }
  throw new Error(`Tab does not reach ${element}`);
}

const expectNoSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test("home and plan work by keyboard and do not scroll sideways at 390 px", async ({ page, viewer }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(viewer.url);
  await expect(heading(page, "All features")).toBeVisible();
  await expectNoSidewaysScroll(page);

  const menu = page.getByRole("button", { name: "Menu" });
  await tabTo(page, menu);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(page.getByRole("searchbox")).toBeHidden();

  await tabTo(page, page.getByRole("table").getByRole("link", { name: "Backlog" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/feature\/backlog-20260527$/);
  await tabTo(page, page.getByRole("navigation", { name: /^Steps of/ }).getByRole("link", { name: /^Plan/ }));
  await page.keyboard.press("Enter");
  await expect(heading(page, "Plan")).toBeVisible();

  const story = page.locator("details.story").first();
  await tabTo(page, story.locator("summary"));
  await expectNoSidewaysScroll(page);
  await page.keyboard.press("Enter");
  await expect(heading(page, "Acceptance criteria").first()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await tabTo(page, story.getByRole("link").first());
});

test("Back and reload return to where the reader was", async ({ page, viewer }) => {
  await page.goto(viewer.url + LONG);
  await allDrawn(page);
  const middle = await page.evaluate(() => Math.round(document.documentElement.scrollHeight / 2));
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, middle);
  await expect.poll(() => scrollY(page)).toBe(middle);
  const line = await topBlock(page);

  const isBack = async () => {
    await expect(heading(page, /TRD/).first()).toBeAttached();
    await allDrawn(page);
    await expect.poll(async () => Math.abs(await scrollY(page) - middle)).toBeLessThan(50);
    expect(await topBlock(page)).toBe(line);
  };
  await page.reload();
  await isBack();
  await page.getByRole("navigation", { name: "Shield docs" }).getByRole("link", { name: "Backlog" }).click();
  await expect(page).toHaveURL(/\/feature\/backlog-20260527$/);
  await expect.poll(() => scrollY(page)).toBe(0);
  await page.goBack();
  await isBack();
  await page.reload();
  await isBack();

  // A link with a hash still goes to its heading.
  await page.getByRole("navigation", { name: "Contents" }).getByRole("link", { name: /Milestones/ }).first().click();
  await expectAtTop(page, heading(page, /Milestones/).first());
  await page.goBack();
  await isBack();
});

const paragraphs = (count: number, word: string) =>
  Array.from({ length: count }, (_, i) => `${word} ${i + 1}.\n`).join("\n");

test("a document that is now shorter stays still after Back", async ({ page, viewer }) => {
  const file = viewer.file("docs/shield/long.md");
  await writeFile(file, paragraphs(200, "Line"));
  await page.goto(`${viewer.url}/doc/docs/shield/long.md`);
  await page.mouse.move(700, 400);
  await expect(page.getByText("Line 200.")).toBeAttached();
  await page.mouse.wheel(0, 5000);
  await expect.poll(() => scrollY(page)).toBe(5000);
  await page.getByRole("link", { name: "All features" }).click();
  await expect(heading(page, "All features")).toBeVisible();

  await writeFile(file, paragraphs(80, "Line"));
  await page.goBack();
  await expect(page.getByText("Line 80.")).toBeInViewport();
  const place = await scrollY(page);
  await appendFile(file, `\n${paragraphs(100, "More")}`);
  await expect(page.getByText("More 100.")).toBeAttached();
  await page.waitForTimeout(300); // A wrong move would come with the next layout.
  expect(await scrollY(page)).toBe(place);
});

test("a plan whose stories are closed by a reload stays still when stories are added", async ({ page, viewer }) => {
  await page.setViewportSize({ width: 1360, height: 500 });
  await page.goto(`${viewer.url}/feature/backlog-20260527/plan`);
  const summaries = page.locator("details.story summary");
  await expect(summaries.first()).toBeVisible();
  for (const summary of await summaries.all()) await summary.click();
  await page.mouse.move(700, 300);
  await page.mouse.wheel(0, 20000);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(3000);
  const opened = await scrollY(page);
  await page.waitForTimeout(100);
  await page.reload();
  await expect(summaries.last()).toBeInViewport();
  const place = await scrollY(page);
  expect(place).toBeLessThan(opened);

  const file = viewer.file(`${BACKLOG}/plan.json`);
  const plan = JSON.parse(await readFile(file, "utf8"));
  const { stories } = plan.epics.at(-1);
  for (let i = 1; i <= 60; i += 1) stories.push({ ...stories[0], id: `NEW-${i}`, name: `New story ${i}` });
  await writeFile(file, JSON.stringify(plan));
  await expect(page.getByText("New story 60")).toBeAttached();
  await page.waitForTimeout(300);
  expect(await scrollY(page)).toBe(place);
});

test("a reload opens the closed section that the link points into", async ({ page, viewer }) => {
  await writeFile(viewer.file("docs/shield/closed.md"),
    `${paragraphs(60, "Before")}\n<details><summary>More</summary>\n\n## Inside {#inside}\n\n</details>\n\n${paragraphs(60, "After")}`);
  await page.goto(`${viewer.url}/doc/docs/shield/closed.md#inside`);
  await expect(heading(page, "Inside")).toBeInViewport();
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).length)).toBe(1);
  await page.reload();
  await expect(heading(page, "Inside")).toBeInViewport();
});

test("a reload and a link wait for images above the reader", async ({ page, viewer }) => {
  const names = ["one", "two", "three"];
  for (const name of names) {
    await writeFile(viewer.file(`docs/shield/${name}.svg`),
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900"/></svg>');
  }
  await writeFile(viewer.file("docs/shield/pictures.md"),
    `${[...names, "missing"].map((name) => `![${name}](${name}.svg)`).join("\n\n")}\n\n`
    + `${paragraphs(30, "Before")}\n## Below {#below}\n\n${paragraphs(60, "After")}`);
  // Later than the text, as from a slow disk.
  await page.route("**/files/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  const allLoaded = () => expect.poll(() => page.evaluate(() =>
    [...document.images].filter((image) => image.complete).length)).toBe(4);

  await page.goto(`${viewer.url}/doc/docs/shield/pictures.md#below`);
  await allLoaded();
  await expect.poll(() => top(heading(page, "Below"))).toBeLessThan(120);
  await page.mouse.move(700, 400);
  for (const place of [2600, 1500]) {
    await page.mouse.wheel(0, place - await scrollY(page));
    await expect.poll(() => scrollY(page)).toBe(place);
    await page.waitForTimeout(100);
    await page.reload();
    await allLoaded();
    await expect.poll(() => scrollY(page)).toBe(place);
    await page.waitForTimeout(300);
    expect(await scrollY(page)).toBe(place);
  }
});

test("a reload waits for a plan that could not be loaded at first", async ({ page, viewer }) => {
  await page.setViewportSize({ width: 1360, height: 400 });
  await page.goto(`${viewer.url}/feature/backlog-20260527/plan`);
  const stories = page.locator("details.story");
  await expect(stories.first()).toBeVisible();
  await page.mouse.move(700, 300);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => scrollY(page)).toBe(400);
  await page.waitForTimeout(100);

  let isBroken = true;
  await page.route("**/api/plan?*", (route) => isBroken ? route.fulfill({ status: 500 }) : route.continue());
  await page.reload();
  await expect(page.getByText("The viewer answered with an error (500).")).toBeVisible();
  isBroken = false;
  await expect(stories.first()).toBeAttached({ timeout: 8000 });
  await expect.poll(() => scrollY(page)).toBe(400);
});

for (const width of [1360, 390]) {
  test(`Cmd+K and Ctrl+K go to the search box and Escape goes back, at ${width} px`, async ({ page, viewer }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(viewer.url + TRD);
    await allDrawn(page);
    const box = page.getByRole("searchbox", { name: "Search docs" });
    const menu = page.getByRole("button", { name: "Menu" });
    const link = page.getByRole("navigation", { name: /^Steps of/ }).getByRole("link", { name: /^Plan/ });
    for (const keys of ["Meta+k", "Control+k"]) {
      await link.focus();
      await page.keyboard.press(keys);
      await expect(box).toBeFocused();
      await expect(box).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect(link).toBeFocused();
      await expect(box).toBeVisible({ visible: width > 799 });
    }
    // Far down the page, Escape also goes back to the same place in the text, whether
    // the focus was on nothing or on a link that is out of view.
    const lastLink = page.locator("article a").last();
    for (const hasFocus of [false, true]) {
      await lastLink.evaluate((one: HTMLElement, focused) => {
        one.focus({ preventScroll: true });
        if (!focused) one.blur();
        window.scrollTo(0, 3000);
      }, hasFocus);
      const seen = await topBlock(page);
      await page.keyboard.press("Control+k");
      await expect(box).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect.poll(() => scrollY(page)).toBe(3000);
      expect(await topBlock(page)).toBe(seen);
    }
    await page.keyboard.press("Control+k");
    await page.keyboard.type("atomic");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=atomic$/);
    await expect(heading(page, "Search")).toBeVisible();
    if (width < 800) await expect(menu).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("lock");
    // Typed over what was there.
    await expect(box).toHaveValue("lock");
  });
}

test("a wide diagram fits the text, and opens at full size", async ({ page, viewer }) => {
  const chain = Array.from({ length: 14 }, (_, i) => `n${i}[Step number ${i}]`).join(" --> ");
  await writeFile(viewer.file("docs/shield/diagrams.md"), [
    "# Diagrams", "", paragraphs(20, "Before"), "```mermaid", `graph LR\n${chain}`,
    'click n0 "https://example.invalid/linked"', "```", "",
    "```mermaid", "graph LR\na[Small] --> b[One]", "```", "", paragraphs(40, "After"),
  ].join("\n"));
  await page.goto(`${viewer.url}/doc/docs/shield/diagrams.md`);
  await allDrawn(page);
  /** How wide the drawing is, beside its own width. */
  const widths = (drawing: Locator) => drawing.locator("svg").evaluate((one) => ({
    shown: one.getBoundingClientRect().width, own: Number(one.getAttribute("width")),
    ratio: one.getBoundingClientRect().width / one.getBoundingClientRect().height
      / ((one as SVGSVGElement).viewBox.baseVal.width / (one as SVGSVGElement).viewBox.baseVal.height),
  }));
  const wide = page.locator(".diagram .drawing").first();
  const small = page.locator(".diagram .drawing").nth(1);
  const button = page.getByRole("button", { name: "View full size" });
  const dialog = page.getByRole("dialog", { name: "Diagram" });
  const close = dialog.getByRole("button", { name: "Close" });
  const scroller = dialog.getByRole("group", { name: "Diagram at full size" });

  const column = await page.locator("article").evaluate((one) => one.clientWidth);
  const { shown, own, ratio } = await widths(wide);
  expect(own).toBeGreaterThan(1500);
  expect(shown).toBeCloseTo(column, 0);
  expect(ratio).toBeCloseTo(1, 1);
  const its = await widths(small);
  expect(its.shown).toBeCloseTo(its.own, 0);
  await expect(button).toHaveCount(1);
  const cursor = (drawing: Locator) => drawing.evaluate((one) => getComputedStyle(one).cursor);
  expect([await cursor(wide), await cursor(small)]).toEqual(["zoom-in", "auto"]);
  await small.click();
  await expect(dialog).toHaveCount(0);

  await button.scrollIntoViewIfNeeded();
  const place = await scrollY(page);
  expect(place).toBeGreaterThan(0);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(close).toBeFocused();
  expect((await widths(dialog.locator(".drawing"))).shown).toBeCloseTo(own, 0);
  // Neither over the drawing, which fits from top to bottom, nor beside the dialog.
  for (const [x, y] of [[600, 450], [600, 30], [4, 450]]) {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(150);
    expect(await scrollY(page), `wheel at ${x}, ${y}`).toBe(place);
  }
  await tabTo(page, scroller);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => scroller.evaluate((one) => one.scrollLeft)).toBeGreaterThan(0);
  await expect(close).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await scrollY(page)).toBe(place);

  // With the mouse: the drawing opens it, a link in it and a selection do not.
  const words = wide.locator("svg text", { hasText: "Step number 7" }).first();
  const at = (await words.boundingBox())!;
  await page.mouse.move(at.x, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width, at.y + at.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(dialog).toHaveCount(0);
  await wide.locator("svg a").first().click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => page.context().pages().length).toBe(2);
  // Other words: a click on selected ones only clears the selection.
  await wide.locator("svg text", { hasText: "Step number 9" }).first().click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(4, 450);
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await scrollY(page)).toBe(place);

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSidewaysScroll(page);
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await button.click();
  await expectNoSidewaysScroll(page);
  await expect(close).toBeInViewport({ ratio: 1 });
  expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(button).toBeFocused();
});
