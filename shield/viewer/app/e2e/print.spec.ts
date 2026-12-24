import { writeFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./viewer";

const BACKLOG = "docs/shield/backlog-20260527";
const TRD = `/doc/${BACKLOG}/trd.md`;
/** About the width of the text on A4 or Letter paper, in CSS pixels. */
const PAPER = 700;

async function allDrawn(page: Page) {
  await expect(page.locator(".drawing svg").first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}
const asPrinted = async (page: Page) => {
  await page.setViewportSize({ width: PAPER, height: 1000 });
  await page.emulateMedia({ media: "print" });
};
const width = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((one) => one.getBoundingClientRect().width);
/** Each must be in the page, and not printed. */
async function expectNotPrinted(page: Page, selectors: string[]) {
  for (const selector of selectors) {
    await expect(page.locator(selector).first(), selector).toBeAttached();
    await expect(page.locator(selector).first(), selector).toBeHidden();
  }
}

test("only the document prints, at the full width of the page", async ({ page, viewer }) => {
  await page.goto(viewer.url + TRD);
  await allDrawn(page);
  await asPrinted(page);
  await expectNotPrinted(page, [".sidebar", ".menu-button", ".feature-nav", ".contents", ".not-live"]);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await width(page, "main article")).toBeGreaterThan(PAPER - 10);

  await page.emulateMedia({ media: "screen" });
  await page.goto(`${viewer.url}/doc/${BACKLOG}/reviews/prd/2026-05-27/enhanced-prd.md`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await asPrinted(page);
  await expectNotPrinted(page, [".review-runs"]);
  expect(await width(page, "main article")).toBeGreaterThan(PAPER - 10);
});

test("the TRD takes about as many pages as on the old site", async ({ page, viewer }) => {
  await page.goto(viewer.url + TRD);
  await allDrawn(page);
  const pdf = await page.pdf();
  const pages = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)!.length;
  // The old site took 13.
  expect(pages).toBeGreaterThan(8);
  expect(pages).toBeLessThanOrEqual(14);
});

test("wide tables, code and diagrams are not cut off, also with a diagram open at full size", async ({ page, viewer }) => {
  const cells = (word: string) => `| ${Array.from({ length: 12 }, (_, i) => `${word}${i}`).join(" | ")} |`;
  const long = "docs/shield/a-very-long-path/".repeat(8);
  const chain = Array.from({ length: 14 }, (_, i) => `n${i}[Step number ${i}]`).join(" --> ");
  await writeFile(viewer.file("docs/shield/wide.md"), [
    "# Wide", "", cells("Column_heading_"), cells("---").replace(/---\d+/g, "---"), cells("`some.long.name_`"), "",
    "```", long, "```", "", "```mermaid", `graph LR\n${chain}`, "```", "", "After.", "",
  ].join("\n"));
  await page.goto(`${viewer.url}/doc/docs/shield/wide.md`);
  await allDrawn(page);
  await page.getByRole("button", { name: "View full size" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await asPrinted(page);
  await expectNotPrinted(page, [".diagram-button", ".full-size"]);
  await expect(page.locator(".diagram .drawing svg")).toBeVisible();
  const sizes = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    cut: [...document.querySelectorAll("main .scroll-box, main .diagram, main pre, main table")]
      .filter((one) => one.scrollWidth > one.clientWidth + 1).map((one) => one.outerHTML.slice(0, 60)),
    table: document.querySelector("main table")!.getBoundingClientRect().right,
    drawing: document.querySelector(".diagram .drawing")!.shadowRoot!.querySelector("svg")!.getBoundingClientRect().right,
  }));
  expect(sizes.cut).toEqual([]);
  expect(sizes.page).toBeLessThanOrEqual(PAPER);
  expect(sizes.table).toBeLessThanOrEqual(PAPER);
  expect(sizes.drawing).toBeLessThanOrEqual(PAPER);
});

test("the dark theme prints in the light colours, diagrams too", async ({ page, viewer }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(viewer.url + TRD);
  await allDrawn(page);
  const colours = () => page.evaluate(() => {
    const style = getComputedStyle(document.body);
    return [style.backgroundColor, style.color, getComputedStyle(document.querySelector(".drawing")!).filter];
  });
  expect(await colours()).toEqual(["rgb(20, 27, 38)", "rgb(230, 235, 242)", "none"]);
  // The theme stays dark, so the drawing on the page is the dark one: it is turned light.
  await asPrinted(page);
  expect(await colours())
    .toEqual(["rgb(255, 255, 255)", "rgb(22, 32, 46)", "invert(1) hue-rotate(180deg)"]);
  // If the browser prints as light, the dark drawing may still be there, or be drawn again.
  await page.emulateMedia({ media: "print", colorScheme: "light" });
  await allDrawn(page);
  await expect.poll(async () => (await colours())[2]).toBe("none");
});

test("headings stay with their text, and closed stories print closed", async ({ page, viewer }) => {
  await page.goto(`${viewer.url}/feature/backlog-20260527/plan`);
  const stories = page.locator("details.story");
  await expect(stories.first()).toBeVisible();
  await stories.first().locator("summary").click();
  await asPrinted(page);
  await expectNotPrinted(page, [".sidebar", ".feature-nav", ".plan-tabs", ".plan-file"]);
  for (const story of await stories.all()) await expect(story.locator("summary")).toBeVisible();
  await expect(stories.first().locator(".story-body")).toBeVisible();
  await expect(stories.nth(1).locator(".story-body")).toBeHidden();
  const after = await page.locator("main h2").first().evaluate((one) => getComputedStyle(one.parentElement!).breakAfter);
  expect(after).toBe("avoid");
});
