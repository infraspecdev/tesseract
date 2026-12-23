import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { EXPLICIT_ID } from "../src/markdown/anchors";
import { docUrl } from "../src/markdown/links";
import { encodePath } from "../src/paths";
import { REPO, start } from "./viewer";

/** Compares the viewer with the HTML site it replaces, page by page. The old site is
 * built and read by compare_old_site.py. Both go when the old renderer is deleted.
 *
 * It takes a minute and a half, so it is not one of the usual browser tests:
 *   COMPARE_OLD_SITE=1 npx playwright test compare */

/** What the comparison reports and is accepted. Each must still be reported, or the run
 * fails. The same list is in shield/evals/viewer/RED-GREEN.md. */
interface Exception {
  page: string;
  item: string;
  reason: string;
}
const NEVER_WORKED = "It did not work on the old site either.";
const BACKLOG_PLAN_REVIEW = "docs/shield/backlog-20260527/reviews/plan/2026-05-27";
const SKILL_REVIEW = "docs/shield/skill-change-amplification-20260617/reviews/plan/2026-06-17";
const REFACTOR = "docs/shield/plan-trd-refactor-20260524";
const EXCEPTIONS: Exception[] = [
  ...["backlog-20260527", "plan-trd-refactor-20260524", "pm-restructure-v0-20260521",
    "skill-change-amplification-20260617"].map((feature) => ({
    page: `docs/shield/${feature}/plan.json`,
    item: "no link leads to the raw file",
    reason: "A loss. The file is data for tools, so links to it lead to the feature's stories. It is "
      + "still in the project, and at its /doc/ address.",
  })),
  ...["prd.md", "trd.md"].map((name) => ({
    page: `${BACKLOG_PLAN_REVIEW}/enhanced-plan.md`,
    item: `link was already dead: /doc/${BACKLOG_PLAN_REVIEW}/${name}`,
    reason: NEVER_WORKED,
  })),
  ...["summary.md", "enhanced-plan.md"].map((name) => ({
    page: `${SKILL_REVIEW}/${name}`,
    item: "link was already dead: /doc/docs/shield/adr/0002-reduce-skill-change-amplification.md",
    reason: NEVER_WORKED,
  })),
  {
    page: `${REFACTOR}/reviews/plan/2026-05-25/enhanced-plan.md`,
    item: `link still opens only the document, not the place: /doc/${REFACTOR}/plan.md#epic-1-s1--author-the-`
      + "canonical-14-section-trd-template-with-domain-aware-prompting--prioritynbsphigh",
    reason: NEVER_WORKED,
  },
  {
    page: "docs/shield/devcontainer-implement-20260518/research.md",
    item: "<a>: 52 before, 60 now",
    reason: "Eight bare web addresses are links now. They were plain text.",
  },
  {
    page: "docs/shield/skill-change-amplification-20260617/plan.md",
    item: "link does not open: /doc/docs/adr/0002-reduce-skill-change-amplification.md",
    reason: "The browser opened the bare Markdown file from the disk. The viewer shows only files in "
      + "the docs folders, and docs/adr is not one of them. It says so on the page.",
  },
];

// What compare_old_site.py writes.
interface Target {
  kind: "page" | "external";
  href: string;
  /** From the project root: the Markdown that the linked page was made from. */
  path?: string;
  hash?: string;
  /** The file was there. */
  opens?: boolean;
  /** So was the place in it. */
  lands?: boolean;
}
interface OldPage {
  /** The document's path from the project root. */
  source: string;
  /** An "html" document is one that Shield did not make from Markdown. */
  format: "md" | "html";
  headings: { level: number; text: string; id: string }[];
  contents: { text: string; id: string }[];
  links: ({ text: string } & Target)[];
  images: ({ alt: string } & Target)[];
  diagrams: number;
  /** How many elements there are of each kind. */
  shapes: Record<string, number>;
  /** The exact text of each code block, but for white space at its end. */
  code: string[];
  text: string;
}
interface Corpus {
  project: string;
  /** What the dashboard and the Features menu linked to. */
  menu: ({ text: string } & Target)[];
  pages: OldPage[];
}

const TABS = 4;
/** Counted on both sides, so that text which lost its form is noticed. */
const SHAPES = ["a", "blockquote", "br", "code", "del", "details", "em", "h5", "h6", "hr", "li", "ol", "p", "pre",
  "strong", "table", "td", "th", "ul"];
const squash = (text: string) => text.trim().replace(/\s+/g, " ");
const withoutId = (text: string) => squash(text.replace(EXPLICIT_ID, ""));

/** Runs in the browser. What the document shows, read as the script reads the old pages.
 * Its root is the article, or the body of the frame that an HTML document is in. */
function readDocument(article: HTMLElement, shapes: string[]) {
  // The same list as in compare_old_site.py.
  const blocks = new Set(("address article aside blockquote br dd details div dl dt figure footer h1 h2 h3 h4 "
    + "h5 h6 header hr li main nav ol p pre section summary table tbody td tfoot th thead tr ul").split(" "));
  article.querySelectorAll("details").forEach((one) => { one.open = true; });
  const textOf = (node: Node): string => {
    if (node instanceof Text) return node.data;
    if (!(node instanceof HTMLElement) || !node.checkVisibility()) return "";
    if (node.matches(".diagram, .diagram-error")) return " ";
    if (node instanceof HTMLInputElement) return node.checked ? "[x]" : "[ ]";
    const inner = [...node.childNodes].map(textOf).join("");
    return blocks.has(node.localName) ? ` ${inner} ` : inner;
  };
  const tidy = (text: string) => text.trim().replace(/\s+/g, " ");
  const drawings = [...article.querySelectorAll(".drawing")].map((one) => one.shadowRoot?.querySelector("svg"));
  return {
    headings: [...article.querySelectorAll("h1, h2, h3, h4")].map((one) => ({
      level: Number(one.localName[1]),
      text: tidy(textOf(one)),
      ids: [one, ...one.querySelectorAll("[id]")].map(({ id }) => id).filter(Boolean),
    })),
    contents: [...document.querySelectorAll<HTMLAnchorElement>('main nav[aria-label="Contents"] a')].map((one) => ({
      text: tidy(one.textContent!), id: decodeURIComponent(one.hash.slice(1)),
    })),
    links: [...article.querySelectorAll("a")].filter((one) => one.hasAttribute("href") && one.checkVisibility())
      .map((one) => ({ text: tidy(textOf(one)), href: one.href })),
    images: [...article.querySelectorAll("img")].map((one) => ({ alt: one.alt, isLoaded: one.naturalWidth > 0 })),
    drawn: drawings.filter((svg) => svg && svg.getBoundingClientRect().height > 20
      && [...svg.querySelectorAll("text")].some((one) => /\w/.test(one.textContent!))).length,
    failed: article.querySelectorAll(".diagram-error").length,
    shapes: Object.fromEntries(shapes.map((name) => [name, article.querySelectorAll(name).length])),
    // As laid out: this also notices styles that join the lines.
    code: [...article.querySelectorAll<HTMLElement>("pre")].filter((one) => !one.closest(".diagram-error"))
      .map((one) => one.innerText.trimEnd()),
    text: tidy(textOf(article)),
  };
}

/** The runs of words that differ. Git compares, with one word on each line. */
async function wordChanges(work: string, before: string, after: string) {
  const folder = await mkdtemp(path.join(work, "words-"));
  await writeFile(path.join(folder, "before"), before.replaceAll(" ", "\n") + "\n");
  await writeFile(path.join(folder, "after"), after.replaceAll(" ", "\n") + "\n");
  const { status, stdout, stderr } = spawnSync("git",
    ["diff", "--no-index", "--no-color", "--no-ext-diff", "--text", "-U0", "before", "after"],
    { cwd: folder, encoding: "utf8", maxBuffer: 1 << 28 });
  if (status !== 0 && status !== 1) throw new Error(`git diff failed: ${stderr}`);
  return stdout.split(/^@@.*$/m).slice(1).map((change) => {
    const words = (sign: string) => change.split("\n")
      .filter((line) => line.startsWith(sign)).map((line) => line.slice(1)).join(" ");
    return { lost: words("-"), added: words("+") };
  });
}

/** Calls work for every item, in several windows at once. Work may add more items. */
async function inTabs<T>(browser: Browser, items: T[],
  work: (page: Page, item: T, add: (more: T[]) => void) => Promise<void>) {
  const waiting = [...items];
  let running = 0;
  await Promise.all(Array.from({ length: TABS }, async () => {
    // Its own context: tabs of one share six connections, and each holds one open.
    const context = await browser.newContext();
    const page = await context.newPage();
    while (waiting.length > 0 || running > 0) {
      const item = waiting.shift();
      if (item === undefined) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        continue;
      }
      running += 1;
      try {
        await work(page, item, (more) => waiting.push(...more));
      } finally {
        running -= 1;
      }
    }
    await context.close();
  }));
}

/** Opens an address. False if there is no such page. */
async function open(page: Page, url: string): Promise<boolean> {
  await page.goto(url);
  await expect(page.locator("main h1").first()).toBeVisible();
  return await page.getByRole("heading", { level: 1, name: /not found$|could not be/ }).count() === 0;
}

/** Where the viewer should lead for a file of the old site. */
function addressOf({ path: file, hash }: Target): string {
  const [name, folder] = file!.split("/").reverse();
  return name === "plan.json" ? `/feature/${encodePath(folder)}/plan` : docUrl(file!, hash);
}

const count = { pages: 0, htmlPages: 0, headings: 0, contents: 0, links: 0, dead: 0, nowLands: 0, menu: 0, images: 0,
  diagrams: 0, codeBlocks: 0, words: 0 };

async function compareCorpus(browser: Browser, work: string, { project, menu, pages }: Corpus,
  report: (page: string, item: string) => void) {
  const { url, stop } = await start(path.join(work, "viewer", project));
  try {
    // Every page that a reader can get to from the home page.
    const reached = new Set<string>();
    const seen = new Set(["/"]);
    await inTabs(browser, ["/"], async (page, address, add) => {
      // A link that leads nowhere is checked further down, with the page it is on.
      if (await open(page, url + address)) reached.add(address);
      const links = await page.locator("a[href]").evaluateAll((all) => (all as HTMLAnchorElement[])
        .filter((one) => one.origin === location.origin && one.checkVisibility()).map((one) => one.pathname));
      const found = [...new Set(links)].filter((link) => !seen.has(link));
      found.forEach((link) => seen.add(link));
      add(found);
    });

    /** Addresses that links lead to, and the pages that have the links. mustLand: the
     * old site had the place that the address names. */
    const targets = new Map<string, { sources: Set<string>; mustLand: boolean }>();
    const follow = (address: string, source: string, mustLand: boolean) => {
      const target = targets.get(address) ?? { sources: new Set(), mustLand: false };
      target.sources.add(source);
      target.mustLand ||= mustLand;
      targets.set(address, target);
    };
    for (const entry of menu) {
      count.menu += 1;
      const address = addressOf(entry);
      if (!reached.has(address)) report("menu", `not reachable: ${entry.text}`);
      follow(address, "menu", false);
    }
    const files = [...menu, ...pages.flatMap(({ links }) => links)].map((link) => link.path);
    for (const file of new Set(files.filter((one) => one?.endsWith("/plan.json")))) {
      if (!reached.has(docUrl(file!))) report(file!, "no link leads to the raw file");
    }

    /** For each link that opened the old page's file, but not at the place it named. */
    const onlyOpened: string[] = [];
    await inTabs(browser, pages, async (page, old) => {
      const problem = (item: string) => report(old.source, item);
      const address = docUrl(old.source);
      if (!reached.has(address)) problem("not reachable from the home page");
      if (!await open(page, url + address)) return problem("does not open");
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      const root = old.format === "md" ? page.locator("main article") : page.frameLocator("main iframe").locator("body");
      const now = await root.evaluate(readDocument, SHAPES);
      count.pages += 1;
      if (old.format === "html") count.htmlPages += 1;

      let next = 0;
      for (const { level, text, id } of old.headings) {
        count.headings += 1;
        const name = withoutId(text);
        const place = now.headings.findIndex((one, i) => i >= next && one.level === level && one.text === name);
        if (place < 0) problem(`heading lost: ${name}`);
        else {
          next = place + 1;
          if (id && !now.headings[place].ids.includes(id)) problem(`heading id lost: ${id}`);
        }
      }
      next = 0;
      for (const { text } of old.contents) {
        count.contents += 1;
        const place = now.contents.findIndex((one, i) => i >= next && one.text === withoutId(text));
        if (place < 0) problem(`contents entry lost: ${withoutId(text)}`);
        else {
          next = place + 1;
          const { id } = now.contents[place];
          if (!now.headings.some(({ ids }) => ids.includes(id))) problem(`contents entry leads nowhere: ${text}`);
        }
      }

      const unmatched = [...now.links];
      for (const link of old.links) {
        count.links += 1;
        const isDead = link.kind === "page" && !link.opens;
        if (isDead) count.dead += 1;
        const place = unmatched.findIndex(({ text }) => text === link.text);
        const [match] = place < 0 ? [] : unmatched.splice(place, 1);
        if (isDead) {
          problem(`link was already dead: ${addressOf(link)}`);
          continue;
        }
        const wanted = link.kind === "external" ? new URL(link.href).href : url + addressOf(link);
        if (!match) problem(`link lost: ${link.text} (${link.href})`);
        else if (match.href !== wanted) problem(`link leads elsewhere: ${link.text} (${match.href}, not ${wanted})`);
        else if (link.kind === "page") {
          const to = addressOf(link);
          follow(to, old.source, link.lands!);
          if (!link.lands) onlyOpened.push(to);
        }
      }
      for (const image of old.images.filter(({ kind, opens }) => kind === "page" && opens)) {
        count.images += 1;
        if (!now.images.some(({ alt, isLoaded }) => alt === image.alt && isLoaded)) problem(`image lost: ${image.href}`);
      }

      count.diagrams += old.diagrams;
      if (now.failed > 0) problem(`diagrams that could not be drawn: ${now.failed}`);
      if (now.drawn !== old.diagrams) problem(`diagrams drawn: ${now.drawn} of ${old.diagrams}`);

      for (const name of SHAPES) {
        const [before, after] = [old.shapes[name] ?? 0, now.shapes[name]];
        if (before !== after) problem(`<${name}>: ${before} before, ${after} now`);
      }

      count.codeBlocks += old.code.length;
      // The number of blocks is compared above.
      old.code.forEach((code, i) => {
        const before = code.split("\n"), after = now.code[i]?.split("\n") ?? [];
        const line = before.findIndex((one, n) => one !== after[n]);
        if (line >= 0) {
          problem(`code block ${i + 1}, line ${line + 1}: “${before[line]}” is now “${after[line] ?? ""}”`);
        } else if (after.length > before.length) problem(`code block ${i + 1} has more lines now`);
      });

      count.words += old.text.split(" ").length;
      // The old site showed the {#id} of a heading. Hiding those is intended.
      let ids = old.headings.filter(({ text }) => EXPLICIT_ID.test(text)).length;
      for (const { lost, added } of await wordChanges(work, old.text, now.text)) {
        if (!added && /^\{#\S+\}$/.test(lost) && ids-- > 0) continue;
        problem(`text: “${lost}” is now “${added}”`);
      }
    });

    // Follow every link, once for each address.
    await inTabs(browser, [...targets], async (page, [address, { sources, mustLand }]) => {
      const problem = (item: string) => sources.forEach((source) => report(source, item));
      if (!await open(page, url + address)) return problem(`link does not open: ${address}`);
      if (/^\/feature\/[^/]+\/plan$/.test(address)) {
        const stories = page.locator("details.story");
        await expect(page.locator(".plan").getByText("Loading…")).toHaveCount(0);
        if (await stories.count() === 0) return problem(`the plan page shows no stories: ${address}`);
      }
      const hash = decodeURIComponent(address.split("#")[1] ?? "");
      if (hash) {
        const isThere = await page.evaluate((id) => [...document.querySelectorAll("main article [id]")]
          .some((one) => one.id === id || one.id === `user-content-${id}`), hash);
        if (isThere) count.nowLands += onlyOpened.filter((one) => one === address).length;
        else problem(mustLand ? `link has no place to go to: ${address}`
          : `link still opens only the document, not the place: ${address}`);
      }
    });
  } finally {
    await stop();
  }
}

test("the viewer loses only what is accepted above", async ({ browser }) => {
  test.setTimeout(300_000);
  const work = await realpath(await mkdtemp(path.join(tmpdir(), "shield-compare-")));
  const problems: { page: string; item: string }[] = [];
  try {
    const site = path.join(work, "site");
    await mkdir(site);
    const built = spawnSync("uv", ["run", "--no-project", "--python", ">=3.11", "--with", "html5lib",
      path.join(REPO, "shield/evals/viewer/compare_old_site.py"), site], { cwd: work, encoding: "utf8" });
    expect(built.status, built.stderr).toBe(0);
    const corpora: Corpus[] = JSON.parse(await readFile(path.join(site, "pages.json"), "utf8"));
    for (const corpus of corpora) {
      expect(corpus.pages.length, corpus.project).toBeGreaterThan(0);
      await compareCorpus(browser, site, corpus, (page, item) => problems.push({ page, item }));
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  console.log("Compared:", JSON.stringify(count));

  const isSame = (a: { page: string; item: string }, b: { page: string; item: string }) =>
    a.page === b.page && a.item === b.item;
  const losses = problems.filter((problem) => !EXCEPTIONS.some((one) => isSame(one, problem)));
  const unused = EXCEPTIONS.filter((one) => !problems.some((problem) => isSame(one, problem)));
  expect.soft(losses.map(({ page, item }) => `${page}: ${item}`)).toEqual([]);
  expect.soft(unused, "Exceptions that match nothing").toEqual([]);
  // A comparison of nothing proves nothing.
  for (const what of ["pages", "htmlPages", "headings", "links", "diagrams", "codeBlocks"] as const) {
    expect.soft(count[what], what).toBeGreaterThan(0);
  }
});
