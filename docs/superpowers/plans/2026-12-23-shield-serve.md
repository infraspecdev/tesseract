# Shield Serve Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/shield serve` opens every Shield doc in a local, read-only React app that updates as files change, and replaces the static HTML site.

**Architecture:** A standard-library Python server scans the docs folders and exposes a small JSON API plus server-sent events. A React app, built ahead of time and committed, reads that API and renders Markdown in the browser. The old renderer is deleted only after a comparison shows nothing is lost.

**Tech Stack:** Python 3.11+ (stdlib, run with `uv`), React 19, TypeScript, Vite, react-router-dom 7, react-markdown 10, Mermaid 10, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-shield-serve-design.md`

**Mockup:** `https://claude.ai/artifact/HRemPuhPY1w6So1N2KTwzG`. Task 4 records its tokens, so implementers do not need to open it.

## Global Constraints

- The server uses the Python standard library only. pytest is a test-only dependency (`uv run --with pytest`).
- The server starts with `uv run --no-project --python ">=3.11"`.
  - **Why `--no-project`:** without it, `uv` treats the viewer as part of any Python project it is started in. It could write `.venv` and `uv.lock` there, install that project's dependencies first, or fail because of that project's `pyproject.toml`.
  - **Why `--python ">=3.11"`:** `--no-project` also ignores the project's Python setting, so the minimum version has to be stated. `uv` finds or downloads one that fits.
- The server listens on `127.0.0.1` only, answers GET and HEAD only, and never writes to the project.
- Default port 4747. If something else has it, use the next free port.
- Users never need Node. Nothing is loaded from a CDN or any other host at runtime.
- `shield_index.scan()` stays the only code that knows the feature layout, and its output does not change.
- Paths in the API are POSIX paths relative to the project root, e.g. `docs/shield/backlog-20260527/trd.md`.
- Mermaid stays on major version 10, the version `validate_mermaid.py` checks against.
- UI copy is plain, sentence case, without ALL CAPS labels. Status is never shown by colour alone. Everything works by keyboard and at 390 px width.
- Test first: write the test, watch it fail for the expected reason, then implement.
- The Shield version, 2.34.0, goes only in `.claude-plugin/marketplace.json` (Task 11).
- Commit messages end with the two attribution lines used by the existing commits on this branch. Do not push.

## Review Focus

1. **Seven or more tabs open.** Browsers allow about six connections per host, so one event stream per tab would hang the seventh. A hidden tab must release its stream. (Task 4)
2. **File names with spaces, `#`, `%` or non-ASCII characters.** They must open, and links to them must work. (Tasks 2 and 5)
3. **`plan.json` that is valid JSON but the wrong shape,** such as no `epics`, or a story with no milestone. Show what is there; never a blank page. (Tasks 1 and 6)
4. **The open document is deleted or renamed.** Show "not found" with the file name, and recover when it returns. (Task 5)
5. **A file that is not valid UTF-8.** Show it with replacement characters; the index must still load. (Task 2)

## File Structure

```
shield/viewer/
├── server/
│   ├── serve.py       # CLI: pick folder and port, reuse a running viewer, start
│   ├── project.py     # find the docs folder and the project root
│   ├── catalog.py     # build the index the app uses; the allow-list of files
│   ├── search.py      # text search over catalogued Markdown
│   ├── watch.py       # notice file changes, tell subscribers
│   ├── http_app.py    # routes, headers, safety rules
│   └── test_*.py
├── app/
│   ├── src/api/       # types, fetching, live updates
│   ├── src/markdown/  # Markdown to React: anchors, links, diagrams
│   ├── src/pages/     # one file per page
│   ├── src/shell/     # sidebar, step line, not-live banner
│   ├── src/styles/    # tokens.css, base.css
│   └── e2e/           # Playwright
└── dist/              # committed build
```

Server tests: `cd shield/viewer/server && uv run --no-project --with pytest pytest -q`
App tests: `cd shield/viewer/app && npm test`

---

### Task 1: Project and catalog

**Files:**
- Create: `shield/viewer/server/project.py`, `shield/viewer/server/catalog.py`
- Test: `shield/viewer/server/test_project.py`, `shield/viewer/server/test_catalog.py`

**Interfaces:**
- Consumes: `shield/scripts/shield_index.py`: `scan(output_dir: Path) -> dict`, `review_runs(feature: Path, review_type: str) -> list[Path]`, `REVIEW_TYPES`.
- Produces:
  - `project.Project(root: Path, docs_dir: Path)`: frozen dataclass of resolved absolute paths, with property `lld_dir = root / "docs/lld"`.
  - `project.locate(argument: str | None, cwd: Path) -> Project`
  - `catalog.build(project: Project) -> dict`, JSON-ready, shaped as below.
  - `catalog.document_paths(index: dict) -> dict[str, dict]`: every DocRef in the index by `path`. This is the allow-list.

```
Index     = {docsDir, features: [Feature], designDocs: [DocRef], other: [DocRef]}
DocRef    = {path, title, kind, format: "md"|"html"|"json"}
            kind: research|prd|trd|architecture|plan|plan_json|lld|review|other
Feature   = {id, title, started: "YYYY-MM-DD"|null, steps: [Step x5],
             documents: [DocRef], other: [DocRef],
             reviews: {prd|plan|code: [ReviewRun], newest first}, stories: Stories|null}
Step      = {name: research|prd|trd|plan|build, state: done|started|none, path: str|null}
Stories   = {total, finished, inReview, inProgress, blocked}
ReviewRun = {id, date, run: int, verdict: str|null,
             summary: DocRef|null, enhanced: DocRef|null, reports: [DocRef], other: [DocRef]}
```

Rules the tests pin:

| Topic | Rule |
|---|---|
| Docs folder | Argument, else `output_dir` in the nearest `.shield.json` at or above `cwd`, else `docs/shield` at the git root (else `cwd`) |
| Project root | Nearest ancestor of the docs folder with `.shield.json`, else the git root, else the folder that holds `docs/shield`, else the docs folder itself |
| Feature title | Drop a trailing `-YYYYMMDD`, turn hyphens into spaces, capitalise the first letter |
| Feature order | Newest `started` first, no date last, ties by id |
| Document title | Research, PRD, TRD, Architecture, Plan; an LLD's file name without `lld-`; for others, the file name with hyphens as spaces |
| `trd` step | `trd` document, else `architecture` |
| `plan` step | `plan` document, else `plan_json` |
| `build` step | done: `total > 0` and all finished. started: any story in progress, in review or finished, or any code review. `path` is null |
| Finished statuses | `done`, `completed` |
| Verdict | `verdict` and `composite` from `review-comments.json` if present; else the text after "Verdict:" in `summary.md`, up to the next `*` or line end, at most 80 characters; else null |
| Other files | `.md` files not already listed. Skip dotfiles, `outputs/`, and files inside review runs, which go in the run's `other` |

- [ ] **Step 1: Write `test_project.py`**

```python
def test_argument_wins(tmp_path): ...            # locate("x/docs", tmp_path).docs_dir == tmp_path/"x/docs"
def test_output_dir_from_shield_json_in_parent(tmp_path): ...   # cwd = tmp/src/deep; output_dir "design" -> tmp/design
def test_default_is_docs_shield_at_git_root(tmp_path): ...
def test_nested_project_uses_its_own_root(tmp_path): ...
    # outer and inner .shield.json; serving inner/docs/shield from outer -> root == inner
def test_missing_folder_is_not_an_error(tmp_path): ...
```

- [ ] **Step 2: Write `test_catalog.py`**

```python
def test_feature_title_and_start_date():  # "backlog-20260527" -> ("Backlog", "2026-05-27"); "auth" -> ("Auth", None)
def test_features_sort_newest_first_undated_last(): ...
def test_steps_for_partial_feature():     # prd.md + plan.json only -> none, done, none, done, none
def test_architecture_counts_as_trd_only_without_trd(): ...
@pytest.mark.parametrize("statuses,review,state", [
    (["done", "completed"], False, "done"), (["done", "ready"], False, "started"),
    (["in-review"], False, "started"), (["in-progress"], False, "started"),
    (["blocked", "ready"], False, "none"), ([], True, "started"), ([], False, "none")])
def test_build_state(...): ...
def test_story_counts():                  # {total: 5, finished: 2, inReview: 1, inProgress: 1, blocked: 0}
@pytest.mark.parametrize("text", ["{", "[]", "{}", '{"epics": null}', '{"epics": [{"stories": [3]}]}'])
def test_bad_plan_json_does_not_break_index(text): ...  # feature still listed; stories None or total 0
@pytest.mark.parametrize("line,verdict", [
    ("## Verdict: **Ready — composite 3.49 (B+)** x", "Ready — composite 3.49 (B+)"),
    ("> **Verdict: Ready, pending one P0 doc-fix.** The", "Ready, pending one P0 doc-fix."),
    ("no verdict here", None)])
def test_verdict_from_summary(line, verdict): ...
def test_verdict_prefers_review_comments_json():  # {"verdict": "Needs Work", "composite": 2.69} -> "Needs Work, 2.69"
def test_reviews_newest_first_with_same_day_runs(): ...  # 2026-05-27_2 before 2026-05-27; run == 2
def test_unknown_markdown_is_other():     # handoff.md in feature.other; root note.md in index["other"]; .framing-brief.md absent
def test_folder_with_only_unknown_markdown_is_listed_in_root_other(): ...
def test_design_docs_come_from_project_root(): ...
def test_numbered_folders_and_html_only_plan():  # uses a copy of shield/examples/python-api/docs
    # plan step path ends "plan/1-input-validation-and-auth/plan.html"; code review run "1-master" listed
def test_document_paths_covers_every_docref(): ...
def test_scan_output_is_unchanged(): ...  # scan() before and after build() is equal, no files written
```

- [ ] **Step 3: Run the server tests.** Expected: FAIL, `ModuleNotFoundError: project`.
- [ ] **Step 4: Implement `project.py` and `catalog.py`.** Import `shield_index` by adding `shield/scripts` to `sys.path` relative to the file.
- [ ] **Step 5: Run the server tests.** Expected: PASS.
- [ ] **Step 6: Commit** `feat(shield): index Shield docs for the viewer`

---

### Task 2: HTTP API and safety

**Files:**
- Create: `shield/viewer/server/http_app.py`, `shield/viewer/server/search.py`
- Test: `shield/viewer/server/test_http_app.py`, `shield/viewer/server/test_search.py`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `http_app.make_server(project: Project, port: int, dist: Path) -> ThreadingHTTPServer`, bound to `127.0.0.1`, daemon threads.
  - `search.search(project: Project, index: dict, query: str, limit: int = 100) -> dict` returning `{results: [{path, title, feature: str|null, line: int, text}], truncated: bool}`.

| Route | Response |
|---|---|
| `/api/index` | `catalog.build()` |
| `/api/document?path=` | `{path, title, kind, format, text}`; 404 `{error: "not_found", path}` |
| `/api/plan?feature=` | `{plan: object|null, error: str|null}`; 404 for an unknown feature |
| `/api/search?q=` | `search()`; fewer than 2 characters gives no results |
| `/api/health` | `{app: "shield-viewer", viewer: <absolute viewer dir>, docsDir: <absolute>}` |
| `/files/<path>` | png, jpg, jpeg, gif, webp or svg inside the two docs folders |
| `/assets/…` | Files in `dist/assets`, cached as immutable |
| any other GET | `dist/index.html`, so app routes can be reloaded; unknown `/api/` paths are a JSON 404 |

Headers on every response:

```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Cross-Origin-Resource-Policy: same-origin
Cache-Control: no-store          (except /assets/)
```

SVGs under `/files/` get `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` instead. `'unsafe-inline'` for styles is needed because Mermaid puts a `<style>` in each diagram.

- [ ] **Step 1: Write the tests** against a real server on port 0 with a temporary project and a stub `dist`.

```python
def test_index_document_and_plan(): ...
@pytest.mark.parametrize("name", ["a b.md", "a#b.md", "100%.md", "résumé.md"])
def test_document_with_special_characters(name): ...
def test_non_utf8_document_uses_replacement_characters(): ...   # b"caf\xe9" -> "caf\ufffd"; /api/index is 200
def test_invalid_plan_reports_error_and_recovers(): ...         # "{" -> plan None, error mentions line 1; fix file -> error None
@pytest.mark.parametrize("path", ["../secret.md", "/etc/passwd", "docs/shield/../../secret.md",
                                  "README.md", "docs/shield/f/.framing-brief.md"])
def test_document_outside_index_is_404(path): ...
def test_symlink_leaving_docs_is_refused(): ...                 # document and image; text not in body
def test_files_serves_images_only(): ...                        # .png 200, .md 404, encoded ../ 404
def test_svg_is_sandboxed(): ...
@pytest.mark.parametrize("host,status", [("127.0.0.1:{port}", 200), ("localhost:{port}", 200),
                                         ("evil.example", 403), ("evil.example:{port}", 403)])
def test_host_header(host, status): ...
def test_no_host_header_is_refused(): ...
@pytest.mark.parametrize("method", ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
def test_writes_are_refused(method): ...                        # 405
def test_security_headers_and_no_cors(): ...                    # exact CSP; no Access-Control-* header
def test_binds_loopback_only(): ...                             # server_address[0] == "127.0.0.1"
def test_app_routes_fall_back_to_index_html(): ...              # /feature/x -> index.html; /api/nope -> JSON 404
def test_project_is_unchanged_after_every_route(): ...          # hash all files before and after

# test_search.py
def test_matches_are_case_insensitive_with_line_numbers(): ...
def test_searches_features_design_docs_reviews_and_other(): ...
def test_at_most_five_matches_per_document(): ...
def test_limit_sets_truncated(): ...
def test_short_query_returns_nothing(): ...
```

- [ ] **Step 2: Run.** Expected: FAIL, `ModuleNotFoundError: http_app`.
- [ ] **Step 3: Implement.** A document is served only if its path is in `document_paths(index)` and its resolved file is inside `docs_dir` or `lld_dir`. Search covers Markdown only.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shield): add the viewer's read-only HTTP API`

---

### Task 3: Live updates and the command line

**Files:**
- Create: `shield/viewer/server/watch.py`, `shield/viewer/server/serve.py`
- Modify: `shield/viewer/server/http_app.py` (add `/api/events`)
- Test: `shield/viewer/server/test_watch.py`, `shield/viewer/server/test_serve.py`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:
  - `watch.Watcher(project: Project, interval: float = 1.0)` with `start()`, `stop()`, `subscribe() -> queue.Queue[list[str]]`, `unsubscribe(q)`. A queue item is a sorted list of changed paths.
  - `make_server(project, port, dist, watcher)`: `watcher` is a new required argument.
  - `/api/events`: `text/event-stream`; sends `event: change` with `data: {"paths": [...]}`, and a `: ping` comment every 15 seconds.
  - `serve.py [folder] [--port 4747]`. Prints exactly the two lines below, flushed, then serves until SIGINT or SIGTERM and exits 0.

```
Shield viewer: http://127.0.0.1:4747
Reading docs/shield. Pages update as files change.
```

When a viewer is reused, the first line is the same, the second is `Already running.`, and the process exits 0.

- [ ] **Step 1: Write the tests**

```python
# test_watch.py (interval=0.05)
def test_edit_add_delete_and_rename_are_reported(): ...
def test_canonical_lld_change_is_reported(): ...
def test_outputs_and_dotfiles_are_ignored(): ...
def test_docs_folder_created_later_is_noticed(): ...
def test_unsubscribed_queue_gets_nothing(): ...
def test_event_stream_sends_change(): ...
def test_client_disconnect_unsubscribes(): ...

# test_serve.py: runs serve.py as a subprocess with --port on a free port
def test_prints_url_and_serves(): ...
def test_same_folder_reuses_running_viewer(): ...             # second process exits 0, same URL, "Already running."
def test_other_folder_uses_next_port(): ...
def test_other_viewer_install_is_not_reused(): ...            # health returns another "viewer" path -> next port
def test_port_taken_by_something_else_uses_next_port(): ...   # including one that accepts and never answers; under 3 s
def test_missing_folder_still_starts(): ...
def test_sigterm_exits_cleanly(): ...
def test_running_inside_a_python_project_leaves_it_unchanged(): ...
    # cwd has a pyproject.toml with requires-python ">=3.11" and a dependency that does not exist.
    # Start with the exact command from Global Constraints: it serves, no .venv or uv.lock
    # appears, and every file hash is the same. This is why --no-project is there.
```

- [ ] **Step 2: Run.** Expected: FAIL, `ModuleNotFoundError: watch`.
- [ ] **Step 3: Implement.** The watcher compares `{path: (mtime_ns, size)}` snapshots in one daemon thread. The health probe uses a 0.5 second timeout. Try at most 20 ports, then exit 1 with `No free port from 4747 to 4766.`
- [ ] **Step 4: Run.** Expected: PASS, with no leftover `serve.py` process (`pgrep -f viewer/server/serve.py` prints nothing you started).
- [ ] **Step 5: Commit** `feat(shield): start the viewer and report file changes`

---

### Task 4: App shell, live data and the home page

**Files:**
- Create in `shield/viewer/app/`: `package.json`, `package-lock.json`, `.nvmrc` (`22`), `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/api/types.ts`, `src/api/client.ts`, `src/api/live.tsx`, `src/shell/Sidebar.tsx`, `src/shell/NotLiveBanner.tsx`, `src/shell/StepMarker.tsx`, `src/pages/HomePage.tsx`, `src/styles/tokens.css`, `src/styles/base.css`
- Modify: `.gitignore` (add `shield/viewer/app/node_modules/`, `shield/viewer/app/test-results/`)
- Test: `src/api/live.test.tsx`, `src/shell/Sidebar.test.tsx`, `src/pages/HomePage.test.tsx`

**Interfaces:**
- Consumes: the JSON shapes in Tasks 1 and 2, the events in Task 3.
- Produces:
  - `types.ts`: TypeScript types with the same names and fields as Task 1's shapes.
  - `useApi<T>(url: string): {data: T | undefined, error: ApiError | undefined, loading: boolean}`. Refetches on every change event and on reconnect, keeps old data while it does, and keeps the same object if the response is identical.
  - `<LiveProvider>` and `useIsLive(): boolean`.
  - `<StepMarker state={StepState} label={string} />`: filled with a tick for done, half filled for started, small hollow ring for none. `label` is its accessible name.
  - Routes in `App.tsx`: `/`, `/feature/:id`, `/feature/:id/plan`, `/doc/*`, `/design-docs`, `/search`, and a not-found route. Later tasks replace the placeholder pages.
  - `npm run build` writes `../dist`; `npm test` runs Vitest once; `npm run dev` proxies `/api` and `/files` to port 4747.

Design tokens (light / dark):

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ground` | `#ffffff` | `#141b26` | page |
| `--chrome` | `#eef2f7` | `#0e141d` | sidebar |
| `--ink` | `#16202e` | `#e6ebf2` | text |
| `--muted` | `#525d6c` | `#a5b1c1` | secondary text |
| `--line` | `#d5dce5` | `#334052` | rules, unfinished track |
| `--outline` | `#8793a3` | `#7f8da0` | input and box borders |
| `--accent` | `#2149b0` | `#93b4ff` | links, selection, done |
| `--tint` | `#e3eafa` | `#22314f` | selected background |
| `--attention` | `#8a5200` | `#f0b45a` | blocked, errors |

Type: Atkinson Hyperlegible Next 400/600/700, and Atkinson Hyperlegible Mono 400 for code, both bundled from `@fontsource`. Body 17/27 px, page title 34/40, section 27/34, small 14–15. Text is at most 720 px wide. Corners are 6 px. No shadows or gradients.

Layout: a 248 px sidebar and fluid content with 40/48 px padding. Below 800 px the sidebar becomes a panel behind a "Menu" button. The sidebar has: "Shield", search box, All features, Design docs, Features, Other files, and a last line saying "Live. Watching docs/shield".

Home page: an "All features" table with columns Feature (title, "Started 27 May 2026"), Research, PRD, TRD, Plan, Build and Stories finished ("5 of 11", a bar, and "2 in review" when not zero). A line joins the five step markers. Review counts sit under PRD, Plan and Build. No plan: "No plan yet". On a narrow screen the table scrolls sideways inside its own box.

- [ ] **Step 1: Scaffold the project** with exact dependency versions (no `^`) and `npm ci` working on Node 22.
- [ ] **Step 2: Write the tests**

```tsx
// live.test.tsx, with a fake EventSource
it("refetches when a change event arrives and keeps old data meanwhile")
it("returns the same object when the response has not changed")
it("closes the stream when the tab is hidden, then reopens and refetches when visible")
it("reports not live after an error and live again after reconnecting")
// Sidebar.test.tsx
it("lists features, design docs and other files, and marks the current page with aria-current")
it("hides Other files when there are none")
it("goes to /search?q=… when the search form is submitted")
// HomePage.test.tsx
it("shows a row per feature with an accessible name for each step state")   // "PRD done", "Build started", "Research not started"
it("shows stories finished, in review, and No plan yet")
it("explains what to do when there are no features")   // mentions /research and /prd
it("shows no start date for a folder without one")
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL, missing modules.
- [ ] **Step 4: Implement.** The banner reads "Not live. The viewer has stopped, so this page may be out of date." and disappears on reconnect. A hidden tab is not "not live".
- [ ] **Step 5: Run `npm test && npm run build`.** Expected: PASS, and `shield/viewer/dist/index.html` exists. Do not commit `dist/` until Task 8; add it to `.git/info/exclude` meanwhile.
- [ ] **Step 6: Look at it.** Run `serve.py` on this repo's docs, take headless Chrome screenshots of `/` at 1360 and 390 px, light and dark, and fix what looks wrong. Stop the server you started.
- [ ] **Step 7: Commit** `feat(shield): add the viewer app with live data and a home page`

---

### Task 5: Documents

**Files:**
- Create in `shield/viewer/app/src/`: `markdown/Markdown.tsx`, `markdown/anchors.ts`, `markdown/links.ts`, `markdown/Mermaid.tsx`, `markdown/Contents.tsx`, `pages/DocumentPage.tsx`, `pages/NotFound.tsx`
- Create: `markdown/__fixtures__/old-anchors.json`, generated by the old renderer
- Test: a `.test.ts(x)` beside each file above

**Interfaces:**
- Consumes: Task 4.
- Produces:
  - `<Markdown path={string} text={string} onHeadings?={(h: Heading[]) => void} />`
  - `Heading = {level: 1|2|3|4, text: string, id: string, aliases: string[]}`
  - `headingAnchors(headings: {level: number, text: string}[]): Heading[]`
  - `resolveLink(fromPath: string, href: string): {type: "anchor"|"document"|"image"|"external"|"blocked", to: string}`
  - `docUrl(path: string, hash?: string): string`: `/doc/` plus each path segment encoded.

Anchor rules. The old slug is `markdown-it-py`'s:

```ts
const oldSlug = (t: string) =>
  t.toLowerCase().replaceAll(" ", "-").replace(/[^\p{L}\p{N}_\u4e00-\u9fff\- ]/gu, "");
// Repeats get -1, -2, … in document order. Levels 1 to 4. An empty slug means no id.
```

- A trailing `{#id}` is removed from the text and used as the `id`. The old slug, computed from the text **with** `{#id}`, becomes an alias (an empty `<span id>` in the heading).
- An alias never takes an `id` another heading owns.

Link rules:

| Link | Result |
|---|---|
| `#x` | Scroll to `x`, or `user-content-x` |
| Relative path to a file | `/doc/…` with the hash kept, resolved from the document's folder |
| `…/plan.json` | `/feature/:id/plan` |
| Relative image | `/files/…` |
| `http(s):` or `mailto:` link | New tab, `rel="noopener noreferrer"` |
| `http(s):` image | A link showing its alt text; nothing is fetched |
| Any other scheme | Plain text |

- [ ] **Step 1: Generate the anchor fixture** by running the headings below through `shield/scripts/render-markdown.py` and saving `[{level, text, id}]`: `Plain title`, `§7 High-Level Design {#high-level-design}`, `Repeat`, `Repeat`, `` `code` and *emphasis* ``, `A & B / C`, `Résumé 日本語`, `???`, `snake_case-name`, `Trailing comment <!-- x -->`.

  **Why these headings:** the old site makes heading addresses in Python and the viewer makes them in TypeScript. If the two differ, saved links to sections break. The old renderer's answers are saved once, and the viewer must give the same ones. Each heading covers a case that is easy to get wrong:
  - `Plain title`: the ordinary case.
  - `§7 … {#high-level-design}`: an explicit anchor, whose old address becomes an alias.
  - `Repeat` twice: the second gets `-1`.
  - `` `code` and *emphasis* ``: formatting is dropped but its text is kept.
  - `A & B / C`: symbols are dropped but the spaces around them still count.
  - `Résumé 日本語`: accented and non-English letters are kept.
  - `???`: nothing usable is left, so there is no address.
  - `snake_case-name`: underscores and hyphens are kept.
  - `Trailing comment <!-- x -->`: the comment is left out. Do not trim the text first, because the old code does not.
- [ ] **Step 2: Write the tests**

```tsx
it("matches the old anchors for headings without an explicit id")        // fixture
it("uses {#id}, hides it, and keeps the old anchor as an alias")
it("never lets an alias take another heading's id")
it.each(linkTable)("resolves %s", …)                                      // every row above, plus "a%20b.md", "../../lld/x.md#y"
it("renders tables, strikethrough, task lists and nested lists")
it("hides YAML front matter and HTML comments")
it("removes script, event handlers, iframe, style, form and javascript: URLs from raw HTML")
it("keeps details/summary, br, sub, sup and kbd")
it("draws a mermaid block with strict security and the current theme")
it("shows the error and the source when a diagram does not parse, and renders the rest")
it("does not load mermaid when there is no diagram")
it("shows contents for levels 2 and 3 and marks the section in view")
it("scrolls to the hash after the document loads, and to ?line=N at the nearest block before it")
it("keeps the scroll position when the document changes")
it("shows an HTML document in an iframe with an empty sandbox attribute")
it("names the missing file, and shows the document again when it returns")
```

- [ ] **Step 3: Run.** Expected: FAIL, missing modules.
- [ ] **Step 4: Implement** with `react-markdown`, `remark-gfm`, `remark-frontmatter`, `rehype-raw` and `rehype-sanitize`, in that order. Add heading ids and `data-line` attributes after sanitising. Load Mermaid with a dynamic `import()` and `securityLevel: "strict"`.
- [ ] **Step 5: Run `npm test`.** Expected: PASS.
- [ ] **Step 6: Look at it.** Screenshot `docs/shield/skill-change-amplification-20260617/trd.md` (8 diagrams) and `docs/shield/backlog-20260527/trd.md#high-level-design`, light and dark. Every diagram draws, the second opens at §7, and the browser console shows no CSP errors.
- [ ] **Step 7: Commit** `feat(shield): show Markdown documents in the viewer`

---

### Task 6: Feature pages and plan stories

**Files:**
- Create in `shield/viewer/app/src/`: `shell/FeatureHeader.tsx`, `pages/FeaturePage.tsx`, `pages/PlanPage.tsx`, `pages/planModel.ts`
- Modify: `pages/DocumentPage.tsx` (show `FeatureHeader` for a feature's documents)
- Test: `pages/planModel.test.ts`, `pages/PlanPage.test.tsx`, `pages/FeaturePage.test.tsx`, `shell/FeatureHeader.test.tsx`

**Interfaces:**
- Consumes: Tasks 4 and 5.
- Produces:
  - `groupByMilestone(plan: unknown): {id: string|null, name: string, outcome?: string, finished: number, total: number, stories: Story[]}[]`
  - `featureOf(index: Index, path: string): Feature | undefined`
  - `<FeatureHeader feature={Feature} current={StepName | "designs" | "reviews" | null} />`

Behaviour:

- **Header:** the feature title links to the overview. The five steps are links, in the line from the home page. Research, PRD and TRD open their document; Plan and Build open the plan page. A step without a file is plain text. On the right: "Component designs (3)", which goes to that section of the overview, and "Reviews (4)", which opens the newest review. Each is hidden at zero.
- **Overview:** documents, milestones with progress, the latest review of each type with its verdict, and Other files.
- **Plan page:** two tabs. Stories is `/feature/:id/plan`. Document is `/doc/…/plan.md`, and is hidden if there is no such file. A plan that exists only as HTML opens as a document.
- **Story:** a `<details>` with status, name, priority and id. Open, it shows the description, tasks, acceptance criteria, assignee, links to `design_refs`, and "Open in PM tool" when `pm_url` starts with `http`.
- **Status words:** Ready, In progress, In review, Finished, Blocked. An unknown status is shown as written. Each has its own marker shape.

- [ ] **Step 1: Write the tests**

```tsx
// planModel.test.ts
it("keeps the milestone order from the plan and counts done and completed as finished")
it("puts stories with a missing or unknown milestone under No milestone, last")
it.each([null, [], {}, {epics: null}, {epics: [{stories: [3, null]}]}])("returns what it can for %j", …)
// PlanPage.test.tsx
it("shows status as text for every known status and an unknown one as written")
it("opens a story to its tasks, acceptance criteria and design links")   // trd.md#apis-involved -> /doc/…/trd.md#apis-involved
it("does not link a pm_url that is not http(s)")
it("shows the error for a broken plan.json, then the stories once it is fixed")
it("keeps an opened story open after a live update")
// FeatureHeader.test.tsx
it("links steps that have a file, and marks the current one with aria-current")
it("hides component designs and reviews when there are none")
// FeaturePage.test.tsx
it("lists documents, milestones, latest reviews and other files")
it("shows not found for an unknown feature")
```

- [ ] **Step 2: Run.** Expected: FAIL, missing modules.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Look at it.** Screenshot the backlog overview and plan pages at 1360 and 390 px.
- [ ] **Step 6: Commit** `feat(shield): add feature and plan pages to the viewer`

---

### Task 7: Reviews, design docs and search

**Files:**
- Create in `shield/viewer/app/src/`: `shell/ReviewRuns.tsx`, `pages/DesignDocsPage.tsx`, `pages/SearchPage.tsx`
- Modify: `pages/DocumentPage.tsx` (show `ReviewRuns` beside review documents), `App.tsx`
- Test: a `.test.tsx` beside each new file

**Interfaces:**
- Consumes: Tasks 4 to 6.
- Produces: no new interfaces for later tasks.

Behaviour:

- **Review documents** keep their `/doc/…` address. Beside them, `ReviewRuns` lists the feature's runs by type, newest first, with date, "run 2" for same-day repeats, and verdict. The current run also lists Summary, Enhanced version and each reviewer's report. A run without a summary opens at its first report.
- **Design docs** lists `docs/lld/`. When empty: "No design docs yet. /lld and /implement write them to docs/lld."
- **Search** groups results by feature, then "Design docs" and "Other files". Each result shows the document, the line with the match in `<mark>`, and links to `/doc/…?line=N`. It says "Showing the first 100 matches" when truncated, and "No matches for “x”" when empty.

- [ ] **Step 1: Write the tests**

```tsx
it("lists runs newest first with verdicts and marks the current one")
it("links every report in the current run and opens a run with no summary at its first report")
it("groups results and marks the match without injecting HTML")   // query "<b>"
it("links a result to its line, and says when results are cut off or empty")
it("keeps the query in the address and the search box")
it("lists design docs, or explains how to make one")
```

- [ ] **Step 2: Run.** Expected: FAIL, missing modules.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Look at it.** Screenshot a plan review, the design docs list and a search for `atomic`.
- [ ] **Step 6: Commit** `feat(shield): add reviews, design docs and search to the viewer`

---

### Task 8: Committed build, browser tests and CI

**Files:**
- Create: `shield/viewer/dist/` (built), `shield/viewer/app/e2e/viewer.spec.ts`, `shield/viewer/app/playwright.config.ts`, `shield/viewer/app/scripts/check-dist.sh`
- Modify: `shield/viewer/app/vite.config.ts` (licences), `.github/workflows/test.yml` (new job `viewer`), `.pre-commit-config.yaml`, `shield/tests/run-all.sh` (new section "19. Viewer Server")

**Interfaces:**
- Consumes: Tasks 1 to 7.
- Produces: `check-dist.sh`, which builds into a temporary folder and exits 1 with `shield/viewer/dist is out of date. Run npm run build in shield/viewer/app.` if it differs from the committed build.

- [ ] **Step 1: Write the Playwright tests.** Each run starts `serve.py` on a temporary copy of `docs/`, with the system Chrome or Playwright's Chromium.

```ts
test("home, feature, TRD with a drawn diagram, and an in-page heading link")
test("a story's design link opens the TRD at that section")
test("search opens the matching line")
test("an edit on disk appears without a reload and keeps the scroll position")
test("eight tabs all load")
test("an HTML-only plan shows, and its script does not run")          // python-api example plus an injected <script>
test("no request leaves 127.0.0.1 and the console has no CSP errors") // over every page above
test("home and plan work by keyboard and do not scroll sideways at 390 px")
```

- [ ] **Step 2: Run `npx playwright test`** against `npm run build` output. A failure here is a real defect: fix it with a unit test in the task's own area. Expected at the end: 8 passed.
- [ ] **Step 3: Add licences.** `rollup-plugin-license` writes `dist/THIRD_PARTY_LICENSES.txt`, including both fonts' OFL text. The build fails on a licence that is not MIT, ISC, BSD, Apache-2.0, OFL-1.1, 0BSD, Unlicense or CC0-1.0; add others only after checking they allow redistribution.
- [ ] **Step 4: Check `check-dist.sh` both ways.** Run it on a clean tree: exit 0. Change one string in `src/` without building: exit 1 with the message. Revert.
- [ ] **Step 5: Add CI and hooks.** Job `viewer`: Node from `.nvmrc`, `npm ci`, `npm test`, `check-dist.sh`, `npx playwright install --with-deps chromium`, `npx playwright test`, then the server tests. Pre-commit: server tests on `shield/viewer/server/`, app tests and `check-dist.sh` on `shield/viewer/app/`, and exclude `^shield/viewer/dist/` from the whitespace and end-of-file fixers.
- [ ] **Step 6: Run** `make ci` and `pre-commit run --all-files`. Expected: all pass.
- [ ] **Step 7: Commit** in two commits: `build(shield): commit the viewer build`, then `ci(shield): test the viewer and keep its build current`

---

### Task 9: The commands and their evals

**Files:**
- Create: `shield/commands/serve.md`, `shield/evals/viewer/01-serve.md`, `shield/evals/viewer/02-render-points-to-serve.md`, `shield/evals/viewer/RED-GREEN.md`
- Modify: `shield/commands/render.md`
- Delete: `shield/evals/prd-docs/05-end-to-end-render.md`

**Interfaces:**
- Consumes: `serve.py` from Task 3.
- Produces: `/shield serve [folder]`.

Follow `.claude/skills/updating-plugin-assets/SKILL.md`.

- `serve.md` runs `uv run --no-project --python ">=3.11" "$CLAUDE_PLUGIN_ROOT/viewer/server/serve.py" "$ARGUMENTS"` as a background command, dropping the argument when empty. It reads the first two lines of output and reports the URL. It says the viewer runs until it is stopped or the session ends, does not open a browser, and gives the `uv` install line if `uv` is missing. Frontmatter: `outputs: []`.
- `render.md` runs nothing. It says `/shield serve` replaced it, offers to start that, and mentions that old generated HTML can be deleted. Frontmatter: `outputs: []`.

- [ ] **Step 1: Write the two evals.**
  - `01-serve`: a project with one PRD. The prompt follows `commands/serve.md`, fetches `/api/health` and `/api/index` with `curl`, prints both, then stops the server it started. Structural checks: `Shield viewer: http://127\.0\.0\.1:\d+`, `"app": ?"shield-viewer"`, the feature's folder name.
  - `02-render-points-to-serve`: the same project. The prompt follows `commands/render.md` and answers "no" to starting the viewer. Structural check: `/shield serve`. The harness's unexpected-file check fails it if any HTML is written.
- [ ] **Step 2: RED.** Run both with `EVAL_PLUGIN_DIR` set to `~/.claude/plugins/cache/tesseract/shield/2.33.0`, in parallel. Expected: both fail, `01` because the command does not exist and `02` because HTML is written. Record the output in `RED-GREEN.md`.
- [ ] **Step 3: Write the commands.**
- [ ] **Step 4: GREEN.** Run both with `EVAL_PLUGIN_DIR` set to this worktree's `shield/`. Expected: both pass. Record it, and check no `serve.py` is left running.
- [ ] **Step 5: Run** `python3 shield/evals/_parse_eval.py --check` on the new evals and the output-path lint. Expected: pass. If the lint fails because nothing declares the `*_html` paths any more, list them under `derived:` for now; Task 11 removes them.
- [ ] **Step 6: Commit** `feat(shield): add /shield serve and retire /shield render`

---

### Task 10: Compare with the old site

This is the gate for Task 11. Nothing is deleted until it passes.

**Files:**
- Create: `shield/evals/viewer/compare_old_site.py`, `shield/viewer/app/e2e/compare.spec.ts`
- Modify: `shield/evals/viewer/RED-GREEN.md` (new section "Comparison with the old site")

**Interfaces:**
- Consumes: `site_pages.render_jobs(output_dir)`, `render-markdown.py`, and the viewer.
- Produces: the comparison section, with counts and every exception by name.

- [ ] **Step 1: Write `compare_old_site.py`.** For `docs/shield` and `shield/examples/python-api/docs/shield`, it writes JSON of every old page: source path, headings at levels 1 to 4 with ids, links and images with whether each worked, and number of diagrams.
- [ ] **Step 2: Write `compare.spec.ts`.** For each old page, open its source in the viewer and check:
  - it loads, and is reachable by links from the home page;
  - heading text matches once `{#…}` is removed;
  - every old heading id exists on the new page;
  - every link that worked still works, and every image loads;
  - the same number of diagrams, all drawn.
- [ ] **Step 3: Prove it can fail.** Temporarily hide one document from `catalog.build` and drop aliases in `anchors.ts`. Expected: both are reported. Revert.
- [ ] **Step 4: Run it.** Expected: no differences except links that were already dead and front matter the old site showed as text. Fix anything else in the viewer, test first.
- [ ] **Step 5: Write the comparison section** with pages, headings, links and diagrams compared, and the named exceptions.
- [ ] **Step 6: Commit** `test(shield): compare the viewer with the old HTML site`

---

### Task 11: Delete the old renderer and release

**Files:**
- Delete from `shield/scripts/`: `render-markdown.py`, `render-markdown.sh`, `render-output.sh`, `rerender_all.py`, `site_pages.py`, `write_shield_assets.py`, `test_render_markdown_links.py`, `test_render_markdown_root.py`, `test_render_markdown_toc.py`, `test_render_output.py`, `test_rerender_all.py`, `test_shared_shell_render.py`, `test_site_pages.py`, `test_write_shield_assets.py`
- Delete: `shield/templates/`, `shield/tests/test-render-markdown.py`, `shield/evals/viewer/compare_old_site.py`, `shield/viewer/app/e2e/compare.spec.ts`
- Delete from `shield/examples/python-api/docs/shield/`: `index.html`, `manifest.js`, `shield.css`, `shield-nav.js`, `shield-dashboard.js`. Keep `manifest.json` and `plan.html`.
- Modify: `shield/schema/output-paths.yaml`, `shield/scripts/check_render_separation.py` and its test, `shield/scripts/test_path_resolver.py`, `shield/scripts/test_existing_project_compat.py`, `shield/scripts/test_mermaid_authoring_wiring.py`, `shield/scripts/validate_mermaid.py` (comment), `shield/tests/run-all.sh`, `.github/workflows/test.yml`, `.pre-commit-config.yaml`, `.claude-plugin/marketplace.json`
- Modify text only: `shield/commands/{prd,plan,init,migrate}.md`, `shield/skills/general/{prd-docs,plan-docs,plan-review,research}/SKILL.md`, `shield/skills/general/mermaid-authoring.md`, `shield/docs/artifacts.md`, `shield/evals/README.md`, `README.md`, `CLAUDE.md`, `shield/CHANGELOG.md`

**Interfaces:**
- Consumes: the passed gate in Task 10.
- Produces: Shield 2.34.0.

- [ ] **Step 1: Write the failing tests**
  - `test_check_render_separation.py`: `render.md` is no longer exempt, so a line in it that names `prd.html` is a violation. A new pattern reports `/shield render` as something to run, except in `render.md`.
  - `test_existing_project_compat.py`: the old project works through `catalog.build`, `/backlog view` gives the same badges as now, and source files are untouched.
  - `test_mermaid_authoring_wiring.py`: the Mermaid major version in `shield/viewer/app/package-lock.json` equals the one in `validate_mermaid.py`.
  - `test_path_resolver.py`: no registry key ends in `_html`.
- [ ] **Step 2: Run them.** Expected: the separation, resolver and compat tests fail. The Mermaid test passes, because it replaces a check that reads a file being deleted.
- [ ] **Step 3: Delete the files and update the code.** Remove the `*_html`, `feature_outputs`, `review_outputs_dir` and `global_outputs_dir` keys. `plan-review/SKILL.md` line 82 uses the literal paths `{output_dir}/{feature}/outputs/{plan,trd,plan-architecture}.html`, keeping its `render-check: allow`. Leave every `.gitignore` entry and the entries `/shield init` suggests.
- [ ] **Step 4: Update the text.** Replace "run `/shield render`" with "run `/shield serve`". In `CLAUDE.md`, replace `templates/` with `viewer/` in the structure, say in the rendering rule that skills never render and `/shield serve` shows the docs, and note that `shield/viewer/app` is TypeScript whose build must be committed.
- [ ] **Step 5: Release notes.** Version 2.34.0 in `marketplace.json`, and a changelog entry covering: `/shield serve`, what `/shield render` does now, working section links, no single-file HTML to send, and that old generated HTML can be deleted.
- [ ] **Step 6: Check nothing refers to the old renderer.**

Run: `git grep -nE 'render-markdown|render-output|rerender_all|write_shield_assets|site_pages|shield-(nav|dashboard)|templates/(shell|index)\.html' -- ':!docs/superpowers' ':!shield/CHANGELOG.md' ':!shield/evals/*/RED-GREEN.md' ':!.gitignore'`
Expected: only the patterns in `check_render_separation.py`, its test, and `/shield init`'s gitignore list.

- [ ] **Step 7: Run everything**, independent parts in parallel: `make ci`; all of `shield/scripts` pytest; backlog tests and eval; app tests, `check-dist.sh` and Playwright; `pre-commit run --all-files`; and the evals for the commands whose text changed (`output-paths` prd, plan, plan-review and migrate; both `viewer` evals). Expected: all pass, and no `serve.py` left running.
- [ ] **Step 8: Commit** in three commits: `refactor(shield)!: delete the static HTML renderer`, `docs(shield): point to /shield serve`, `chore(shield): release 2.34.0`

---

## Spec coverage

| Spec section | Tasks |
|---|---|
| Starting it | 1, 3, 9 |
| Pages | 4 to 7 |
| Heading links | 5, 10 |
| Older and imperfect files | 1, 2, 4 (server stops), 5, 6 |
| Server, live updates | 1 to 3 |
| App, committed build | 4, 8 |
| Safety | 2, 5, 8 |
| What happens to `/shield render` | 9, 11 |
| Testing | All; the comparison is 10 |
