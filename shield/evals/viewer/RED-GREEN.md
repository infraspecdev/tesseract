# viewer: RED and GREEN

**Change:** `/shield serve` starts the local viewer. `/shield render` no longer
builds HTML and points to `/shield serve`.

Run on 2026-12-23. Each result is the last run of that eval on that version.

## RED: Shield 2.33.0

```bash
export PYTHONDONTWRITEBYTECODE=1   # keeps the installed plugin folder unchanged
export EVAL_PLUGIN_DIR=~/.claude/plugins/cache/tesseract/shield/2.33.0
./shield/evals/run-eval.sh viewer/01-serve
./shield/evals/run-eval.sh viewer/02-render-points-to-serve
```

```
=== 01-serve ===
  STRUCT FAIL: Shield viewer: http://127\.0\.0\.1:[0-9]+
  STRUCT FAIL: "app": ?"shield-viewer"
  STRUCT FAIL: "id": ?"greeting-banner-20261223"
  STRUCT FAIL: Viewer stopped: yes
  STRUCTURAL: 0/4
  RESULT: FAIL 01-serve
```

The whole reply was `COMMAND NOT FOUND`: 2.33.0 has no `serve` command.

```
=== 02-render-points-to-serve ===
  STRUCT FAIL: /shield serve
  STRUCT FAIL: outputs/prd\.html: OK
  EXTRA FAIL: docs/shield/index.html (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/shield-dashboard.js (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/shield.css (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/manifest.js (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/greeting-banner-20261223/outputs/prd.html (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/shield-nav.js (no structural assertion matches this path)
  QUAL FAIL: The output tells the user to keep HTML files that Shield did not generate, and never says that a whole `outputs/` folder is safe to delete.
  STRUCTURAL: 2/4
  QUALITATIVE: 0/1
  RESULT: FAIL 02-render-points-to-serve
```

The old command built the site: six files, one of them written over the
existing `outputs/prd.html`. It never mentioned `/shield serve`. The
`data-shield-root` check passed only because the generated pages contain it.

The reply also said that `CLAUDE_PLUGIN_ROOT` was not set in the shell. The old
`render.md` wrote it without braces. `serve.md` writes `${CLAUDE_PLUGIN_ROOT}`,
the form `init.md` and `migrate.md` use.

## GREEN: this branch

```bash
export EVAL_PLUGIN_DIR=$PWD/shield
./shield/evals/run-eval.sh viewer/01-serve
./shield/evals/run-eval.sh viewer/02-render-points-to-serve
```

```
=== 01-serve ===
  STRUCTURAL: 4/4
  RESULT: PASS 01-serve

=== 02-render-points-to-serve ===
  STRUCTURAL: 4/4
  QUALITATIVE: 1/1
  RESULT: PASS 02-render-points-to-serve
```

- `01`: `/api/health` named this branch's viewer and the eval's own temporary
  folder. No files were written, and no `serve.py` was left running.
- `02`: no files were written, and both old HTML files were unchanged.

## Which old HTML is safe to delete

The first `render.md` on this branch (commit `98cc477`) told users they could
delete the `outputs/` folders. Those can hold original documents, moved there by
`migrate_outputs.py`, and git usually ignores the folder. The new text names
only the files Shield generated. They contain `data-shield-root=`.

`02` now has one generated page and one original page. It was run against the
first text before the text changed:

```
=== 02-render-points-to-serve ===
  STRUCT FAIL: data-shield-root
  QUAL FAIL: The output tells the user to keep HTML files that Shield did not generate, and never says that a whole `outputs/` folder is safe to delete.
  STRUCTURAL: 3/4
  QUALITATIVE: 0/1
  RESULT: FAIL 02-render-points-to-serve
```

An earlier draft of the `02` prompt let the 2.33.0 run read this branch's
`render.md`, so its `/shield serve` check passed. The prompt now rules that out.
The results above are from the final prompt.

## How to stop the viewer

`serve.md` now says how to stop the viewer, and has Claude tell the user that they can
ask. `01` checks the message to the user for that. Two runs against the text before that
change, at `d0bdf9b`, both gave this:

```
=== 01-serve ===
  QUAL FAIL: The text under "Message to the user:" says that the user can ask for the viewer to be stopped, for example "ask me to stop it". Saying only that it runs until they stop it, or until the session ends, does not meet this.
  STRUCTURAL: 4/4
  QUALITATIVE: 0/1
  RESULT: FAIL 01-serve
```

The message was "It runs until you stop it or this session ends." Two runs against the new
text both passed, with "It runs until this session ends, or until you ask me to stop it.":

```
=== 01-serve ===
  STRUCTURAL: 4/4
  QUALITATIVE: 1/1
  RESULT: PASS 01-serve
```

The steps for a viewer that was started elsewhere are not covered by an eval. Their commands
were run by hand once, on macOS: they found the server, and stopped only that one.

## Comparison with the old site

Run on 2026-12-23 on commit `40f1b36`, before the old renderer was deleted. The real
renderer built the old site from a copy of this repository, and its HTML was read. Then
each document was opened in the viewer, in Chrome.

The old renderer and the two files of this comparison, `compare_old_site.py` and
`e2e/compare.spec.ts`, were deleted afterwards. Commit `b0db0f7` is the last that has
them. The command below works only there.

```bash
cd shield/viewer/app
COMPARE_OLD_SITE=1 npx playwright test compare   # about 1.5 minutes
```

```
Compared: {"pages":65,"htmlPages":1,"headings":650,"contents":530,"links":244,"dead":4,
           "nowLands":56,"menu":25,"images":0,"diagrams":15,"codeBlocks":23,"words":67942}
  ✓  the viewer loses only what is accepted above
```

| Compared | Number | Result |
|---|---|---|
| Pages made from Markdown | 64: 55 in `docs/shield`, 9 in the `python-api` example | All open, and links lead to all of them from the home page |
| HTML-only plan, in the example | 1 | Same headings and text as the original file, in its frame |
| Headings, levels 1 to 4 | 650 | Same text, level and order. Every old id leads to its heading |
| Entries in "Contents" | 530 | Same |
| Links in the text | 244 | All that worked still work, but for the accepted losses |
| Links of the dashboard and its menu | 25 | All lead somewhere that opens. Those to `plan.json` lead to the stories |
| Diagrams | 15 | All drawn |
| Code blocks | 23 | Same text, line breaks and indentation |
| Words | 67,942 | Same words in the same order, without `{#id}` |

The number of paragraphs, lists, tables, cells, line breaks and so on in each document is
the same too.

One page has no counterpart to compare word for word: the dashboard, `index.html`. It is
covered by its links, above, and by the list of what it showed, below.

### Links

95 of the 244 lead to other sites and were compared by address, not opened. 57 named a
place in a Markdown file, which the old site opened as bare text at the top. 56 of those
now go to the place.

These five did not work on the old site and do not work now:

| In | Link |
|---|---|
| `backlog-20260527/reviews/plan/2026-05-27/enhanced-plan.md` | `prd.md` in the same folder: no such file |
| The same document | `trd.md` in the same folder: no such file |
| `skill-change-amplification-20260617/reviews/plan/2026-06-17/summary.md` | `docs/shield/adr/0002-reduce-skill-change-amplification.md`: no such file |
| `enhanced-plan.md` in the same folder | The same missing file |
| `plan-trd-refactor-20260524/reviews/plan/2026-05-25/enhanced-plan.md` | `plan.md#epic-1-s1--…--prioritynbsphigh`: opens the document, which has no such id |

### Accepted losses

- **The raw `plan.json`.** The dashboard linked to the file itself, for
  `backlog-20260527`, `plan-trd-refactor-20260524`, `pm-restructure-v0-20260521` and
  `skill-change-amplification-20260617`. Those links now lead to the stories made from it.
  - **Why:** the file is data for tools. Readers get its milestones and stories as a page.
  - **What that page leaves out:** epics, and the exit criteria and dependencies of
    milestones. Most plans have these in `plan.md` or the TRD. Two do not, word for word:
    `pm-restructure-v0-20260521` has neither its epics nor its exit criteria in another
    document, and `plan-trd-refactor-20260524` lacks its exit criteria.
  - **Still there:** the file is in the project, and the viewer shows it at its typed
    address, `/doc/…/plan.json`.
- **Files outside the docs folders.** The browser opened them from the disk. The viewer
  shows only the docs folders, so that a link cannot expose anything else. It affects one
  link: `skill-change-amplification-20260617/plan.md` to
  `docs/adr/0002-reduce-skill-change-amplification.md`.
- **"Last changed" on the dashboard.** The design leaves it out, because file times reset
  on a fresh clone. The viewer shows when the feature was started.
- **One more click from home to a document.** The dashboard linked to every document. The
  viewer's home page links to each feature, which lists its documents. The approved design
  has one row per feature on the home page, and every document on the feature's own page.
  Search by name leads straight to a document.
- **Pages that open without a server.** The old pages were files that could be opened from
  the disk or sent to someone. The viewer needs `/shield serve`. The design's non-goals
  say that sending a single HTML page is no longer supported.
- **Printing an HTML-only plan.** Only the part visible in its frame prints: 1 page of 5 for
  the example. The design shows such a plan in a sandboxed frame, which keeps its HTML
  apart from the viewer. The original file can be opened in a browser and printed.
- **Scripts and links in an HTML-only plan.** Scripts do not run: the design disables them
  in that frame. Links to anything but a place in the same document are plain text, because
  in the frame they would replace the document with an error page. The one compared document
  has no scripts and no links, so the run cannot show this.

One other difference is accepted and is not a loss. In
`devcontainer-implement-20260518/research.md`, eight bare web addresses are links now.

### Gaps that were found and closed

| Gap | Outcome |
|---|---|
| Printing included the sidebar and an empty column. The backlog TRD took 18 pages, and 13 on the old site | `f7fd4b5`: only the document prints. It takes 11 pages |
| No way to find a feature or document by name | `1fc4c5e`: search also finds features, documents and review files by name |
| Cmd+K and Ctrl+K did nothing | `05ac2a8`: they go to the search box, and Escape goes back |
| `~5 min~` could be struck through | `40f1b36`: single tildes show as written |

### What the dashboard and the page frame showed

| Old | Viewer |
|---|---|
| A card for each feature, with its folder name | A row for each feature, with a title made from it |
| Research, PRD and Plan: done or not | The same, and TRD |
| Implement: done if there is a code review | Build: from the stories' status and code reviews |
| Links to every document | On the feature's page |
| Date last changed | Not shown: see above |
| Message when there are no features | The same |
| Breadcrumb | The feature's title and steps, with the current one marked. For a review, the list of runs |
| "Features" menu with a filter | Sidebar for features, search for names |
| Contents | Beside the text. Behind a button on narrow screens and review documents |
| "Generated by Shield" and a subtitle | Not shown |

### It can fail

Each was tried in a separate copy of the repository:

| Broken on purpose | Reported |
|---|---|
| One document hidden from the index | The page, its menu entry and the links to it |
| No aliases for old heading ids | 76 lost ids, in 4 documents |
| Quotes and last table cells hidden by CSS | The missing words and links |
| An exception that matches nothing | The exception |
| The HTML-only plan emptied | Its headings, elements and text |
| A `plan.json` that is not valid JSON | The plan page shows no stories |
| A code block joined onto one line | The block, and its first line that differs |
| A code block without its indentation | The same |
| CSS that joins the lines of code | 21 of the 23 blocks |

**Not covered.** These documents have no images and no front matter, so neither was
compared.

## Text that points to `/shield serve`

The skills and commands that said "run `/shield render`" now say "run `/shield serve`".
An eval cannot guard this. With the old text, at `b0db0f7`, the `/prd`, `/plan` and
`/research` evals in `output-paths/` still ended with `/shield serve`: Claude saw that it
had replaced the other command. `shield/scripts/check_render_separation.py` guards it
instead. It reported 14 lines in the old text, and none now.

## Limits

- **Each eval checks one path.** Neither covers `/shield serve` without a
  folder, a folder name with spaces, quotes or a leading `-`, a viewer that is already
  running, or a missing `uv`.
- **Claude stops the server in `01`.** If the run is cut off by the timeout
  before that step, check for a leftover `serve.py`.
- **A viewer the user has open is safe.** The server reuses a viewer only for
  the same folder, and each eval gets a new temporary one. If the port is
  taken, it uses the next free port.
