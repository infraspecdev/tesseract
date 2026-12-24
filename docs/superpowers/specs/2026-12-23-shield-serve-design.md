# Shield serve: a local viewer for Shield docs

**Status:** Approved 2026-12-23
**Mockup:** https://claude.ai/artifact/HRemPuhPY1w6So1N2KTwzG (private; the look and layout to match)
**Scope:** PR 2 of 2. PR 1 (#106) took rendering out of the skills and removed `manifest.json`.
**Version:** Shield 2.34.0

## Why

Shield's docs are viewed as separate static HTML pages. They have to be rebuilt by
hand after every change, and it is hard to follow one feature across its research,
PRD, TRD, plan and reviews.

`/shield serve` replaces them with one local app that reads the Markdown and JSON
directly, so what you see is always what is on disk.

## Goals

- One command opens every Shield doc in a browser, with no build step for the user.
- Each feature's documents, stories and reviews are together in one place.
- Pages update by themselves when a file changes.
- Every document the old site showed can be reached in the viewer.
- Older projects work without migration.

## Non-goals

- Editing, commenting or changing story status.
- Hosting, sign-in or sharing over a network.
- Exporting HTML files. Sending someone a single HTML page is no longer supported.
- A database or a stored search index.
- A backlog page. `/backlog` still shows the backlog.
- Fixing `/backlog`'s default paths in other projects. That is a separate bug.

## What would make this a failure

- Users need Node to view docs.
- The viewer writes to the project.
- Another website or machine can read the docs through the server.
- A skill has to know that the viewer exists in order to do its job.

## Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| **React app, shipped prebuilt, with a small Python server** | Built files are committed. Users need only `uv`, which Shield already uses. | **Chosen** |
| React app with a Node server | One language, but every Shield user needs Node | Rejected |
| Go binary | Nothing to install, but one build per platform and a new language here | Rejected |
| Keep static HTML and rebuild on save | Least work, but the pages stay disconnected | Rejected |

If this ever becomes a hosted app for a client team, revisit the server language.

## What the user sees

### Starting it

```
> /shield serve
Shield viewer: http://127.0.0.1:4747
Reading docs/shield. Pages update as files change.
```

- The folder is the command's argument, else `output_dir` in `.shield.json`, else
  `docs/shield` at the repo root.
- `docs/lld/` comes from the project that owns that folder: the nearest parent with a
  `.shield.json`, else the git root, else the folder that holds `docs/shield`.
- If port 4747 is taken by a viewer for the same folder, that one is reused. If
  something else has it, the next free port is used.
- The command starts the server in the background and reports the URL. It runs until
  it is stopped or the Claude session ends. It does not open a browser.
- A missing or empty folder is not an error. The home page says there are no features
  yet and suggests `/research` or `/prd`.

### Pages

```
┌ Shield ──────┬───────────────────────────────────────────┐
│ [Search docs]│ Backlog                                   │
│ All features │ ○────●────●────●────●    Component designs │
│ Design docs  │ Research PRD TRD Plan Build     Reviews   │
│              ├──────────┬────────────────────────────────┤
│ Features     │ contents │ document                       │
│  Backlog     │ §1 …     │                                │
│  …           │ §2 …     │                                │
│ Other files  │          │                                │
│ Live         │          │                                │
└──────────────┴──────────┴────────────────────────────────┘
```

The line of steps, **Research, PRD, TRD, Plan, Build**, is the main idea. On the home page
it shows how far each feature has got. Inside a feature it is also the menu.

| Page | Shows |
|---|---|
| **All features** | The home page. A row per feature, newest start date first: the five steps, review counts, stories finished, start date |
| **Feature overview** | Every document, story progress by milestone, the latest review of each type |
| **Document** | The rendered Markdown with contents, linkable headings and diagrams |
| **Plan** | Two views. **Stories:** milestones with their stories, status, priority, tasks, acceptance criteria and links to design sections and the PM tool. **Document:** `plan.md` |
| **Review** | Summary, enhanced document and each reviewer's report, with a list of earlier runs |
| **Design docs** | The project's canonical LLDs in `docs/lld/` |
| **Search** | Matches in any document, grouped by feature, with the surrounding line |

- Features are named from their folder, without the date: `backlog-20260527` is "Backlog,
  started 27 May 2026". Without a date in the name, no start date is shown and the
  feature sorts last. "Last updated" is not shown, because file times reset on a fresh clone.
- An older `plan-architecture.md` counts as the TRD step when there is no `trd.md`.
- "Build" is complete when every story is finished. It is in progress
  once any story is started, in review or finished, or when a code review exists.
- Story progress counts finished stories, and shows how many are in review separately.
- Markdown files Shield does not recognise are listed under "Other": in the feature for
  files such as `handoff.md`, and in the sidebar for files that belong to no feature.
  Files whose names start with a dot stay hidden.
- Links between documents, such as `./trd.md#high-level-design`, open inside the viewer.
- Light and dark themes follow the system setting.
- Everything works by keyboard and at phone width. Status is never shown by colour alone.

### Heading links

Shield's templates give headings explicit anchors, such as
`## §7 High-Level Design {#high-level-design}`. The old site ignored them: it printed
`{#high-level-design}` in the heading, and links to it did not land. The viewer fixes this.

- An explicit anchor is used as written and is not shown in the heading.
- A heading without one gets the same anchor as on the old site.
- The old site's anchor for an explicit heading still works, so saved links keep working.

### Older and imperfect files

| Situation | What happens |
|---|---|
| Numbered folders, such as `plan/1-auth/` | Read in place, as `shield_index.py` does today |
| A plan that exists only as HTML | Shown in a sandboxed frame with scripts disabled |
| `plan.json` is invalid or half written | The Stories view shows the error. The rest of the app works, and it recovers on the next save |
| A story status the schema does not list, such as `completed` | Shown as written. `done` and `completed` both count as finished |
| A Mermaid diagram that does not parse | The error and the diagram source appear in place. The rest of the page renders |
| A link to a file that does not exist | A "not found" page that names the file |
| The server stops | A banner says the page is no longer live, and it reconnects when the server returns |

## How it works

```
docs/shield/ ─┐
docs/lld/    ─┴─▶ Python server ──JSON + events──▶ React app in the browser
                  (shield_index.scan)
```

### Server: `shield/viewer/server/`

- Python standard library only, run through `uv`. No packages to download, so it
  starts quickly and works offline.
- It is started with `--no-project`, so `uv` ignores the project it is run in and never
  writes a `.venv` or `uv.lock` there. The command states the minimum Python, 3.11.
- `shield_index.scan()` stays the only code that knows the feature layout. "Other"
  files are found by the viewer, so `/backlog` results do not change.
- Read-only: it accepts GET and HEAD, and never writes to the project.

| Endpoint | Returns |
|---|---|
| `/api/index` | Features, documents, reviews, story progress, canonical LLDs |
| `/api/document?path=` | One document's text and type |
| `/api/plan?feature=` | The plan's epics, milestones and stories |
| `/api/search?q=` | Matching lines, capped, reading the files on each query |
| `/api/events` | Server-sent events that say which files changed |
| `/api/health` | The viewer installation and the folder served. A running viewer is reused only if both match, so an upgrade starts the new version |
| `/files/` | Images that documents refer to |

**Live updates:** the server checks file times about once a second and sends an event
when something changes. The browser then refetches what is on screen and keeps the
scroll position. Polling needs no extra package and behaves the same on every platform.

### App: `shield/viewer/app/`

- React, TypeScript and Vite. Markdown is rendered in the browser.
- Mermaid is bundled, and loaded only on pages that have a diagram. Nothing comes
  from a CDN.
- The build goes to `shield/viewer/dist/` and is committed, because plugins are
  installed straight from the repo.
- CI rebuilds it with a pinned Node version and lockfile, and fails if the result
  differs from what is committed.

### Safety

The docs can contain confidential plans, and they can contain text written by others.

- The server listens on `127.0.0.1` only. There is no option to change that.
- Requests with an unexpected `Host` header are refused, and no cross-origin access is
  allowed. This stops other websites from reading the docs through the browser.
- Only files listed in the viewer's own index, and images inside the two docs folders,
  are served. Paths and symlinks that lead outside them are refused.
- HTML inside Markdown is sanitised, Mermaid runs in strict mode, and a content
  security policy blocks outside scripts and connections.

## What happens to `/shield render`

- The command stays, but builds nothing. It says that `/shield serve` replaced it and
  offers to start that.
- These are deleted, with their tests: `render-markdown.{py,sh}`, `render-output.sh`,
  `rerender_all.py`, `site_pages.py`, `write_shield_assets.py`, `shield/templates/`,
  and the generated site files in `shield/examples/python-api/`. The example's only
  copy of its plan, `plan.html`, stays.
- The `*_html` entries leave `output-paths.yaml`. `/plan-review` still finds older HTML
  plans, using their literal paths.
- Tests, CI jobs and pre-commit hooks that use the deleted files are moved to the viewer
  or removed. The Mermaid version check follows Mermaid to the app's lockfile, and the
  older-project tests run against the viewer.
- HTML already in a user's project is left alone. The gitignore entries stay, so old
  files do not show up as changes.
- `check_render_separation.py` stays and loses its `render.md` exemption.
- Every message and doc that says "run `/shield render`" says `/shield serve` instead.

## Testing

Test-first throughout.

- **Server (pytest):** each endpoint, folder and port selection, reuse, live events,
  older layouts, broken `plan.json`, and every rule under Safety.
- **App (Vitest):** story grouping and progress, link handling, heading anchors,
  sanitising, and the cases under "Older and imperfect files".
- **Browser (Playwright, in CI):** open the home page, follow a feature to its TRD, see
  a diagram draw, search, and see an edit appear without a reload.
- **Old site comparison, before anything is deleted:** every page the old renderer
  builds, for this repo and the example, must be reachable in the viewer with the same
  headings, apart from the `{#...}` text. Every link that worked must still work. Links
  to files that do not exist are listed as known exceptions.
- **Evals:** `/shield serve` starts a working viewer and writes nothing to the project.
  `/shield render` points to it and builds no HTML. `prd-docs/05-end-to-end-render` is
  replaced. Each new eval must fail on 2.33.0 first.

## Left to the builder

- Component structure, routing, styling details and the Markdown library.
- The exact event format, search limits and how the server is split into modules.
