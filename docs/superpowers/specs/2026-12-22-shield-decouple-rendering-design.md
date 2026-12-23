# Shield: move HTML rendering and the manifest out of the core skills

**Date:** 2026-12-22
**Status:** Approved (2026-12-22)
**Scope:** PR 1 of 2. PR 2 adds `/shield serve`, a local React viewer.

## Intent

Skills should author and review documents. Viewing those documents is a
separate job. Today the PRD, plan, review and implement skills all carry
rendering steps, so the viewer cannot change without editing every one of them.

They also maintain `manifest.json`, an index of facts the folders already hold.
It drifts: this repo's copy misses two features and lists one with no folder.

PR 1 removes that coupling. PR 2 can then replace the viewer without touching
the core skills.

## Goals

- Skills and commands write Markdown and JSON only.
- `/shield render` is the only thing that produces HTML.
- The feature index is computed from the folders, so it cannot go stale.
- Existing projects keep working with no migration step.
- CI fails if rendering creeps back into a skill or command.

## Non-goals

- Changing how the HTML looks or how the renderer works.
- Building `/shield serve`, or deleting the renderer. Both are PR 2.
- Adding a database. SQLite would be a second copy of the same facts and would
  still need syncing after a pull, branch switch or hand edit.

## Anti-goals

- Hiding the coupling somewhere else, such as a hook that renders automatically.
- Moving, rewriting or deleting files in a user's project.
- Weakening Mermaid validation. It protects the Markdown, so it stays.

## Approaches

### Rendering

| Approach | Trade-off | Outcome |
|---|---|---|
| **`/shield render` is the only renderer** | HTML does not refresh by itself until PR 2 | **Chosen** |
| Render from a hook after each write | Pages stay fresh, but the coupling is hidden and `serve` makes it redundant | Rejected |
| Move rendering to its own plugin | Clean boundary, but one more install for code PR 2 deletes | Rejected |

### Feature index

| Approach | Trade-off | Outcome |
|---|---|---|
| **Scan the folders on demand** | Backlog code and tests change | **Chosen** |
| Keep `manifest.json`, written by a script | Every skill must still call it, and it still drifts after hand edits | Rejected |
| SQLite | Same staleness, plus a binary file that git cannot diff or merge | Rejected |

## Design

### 1. Skills and commands

Remove the render steps, `*_html` outputs, `index.html` regeneration and
HTML-related "done" checks from:

- **Skills:** `prd-docs`, `plan-docs`, `prd-review`, `plan-review`, `review`,
  `implement-feature`, `research`, `summarize`, including their templates.
- **Commands:** `prd`, `plan`, `prd-review`, `plan-review`, `implement`,
  `pm-sync`, `analyze-plan`, `review` and every `review-*` command.
- **Manifest:** remove every "update `manifest.json`" step from the files above.
- **Shared docs:** `manifest-schema.md` is removed. `artifacts.md` describes the
  folder layout and the index.

A skill that finishes a document may mention `/shield render` as the way to view
it. It must not run it.

### 2. Feature index

Add one module, `shield_index`. It is the only code that knows how to discover
features and their documents.

- `scan(output_dir)` returns each feature's documents, LLDs, reviews and
  last-updated time.
- A folder counts as a feature only if it holds a recognised document. Hidden
  folders and the global `outputs/` folder are skipped.
- Review entries point at the source Markdown. The renderer works out its own
  HTML paths.
- Last-updated is the newest source file time in the folder. Rendered output is
  excluded. A fresh clone resets these times, which is acceptable.
- The result is a superset of today's manifest shape, so the backlog's matching
  and pruning rules do not change.

Users of the index:

- `/backlog` view, suggestions and cleanup.
- `/shield render`, which generates its gitignored `manifest.js` from the scan.
- `/shield serve`, in PR 2.

`migrate_outputs.py` stops writing `manifest.json`. This repo's copy is deleted.

### 3. Path registry

The `*_html` entries stay in `output-paths.yaml`. `render.md` becomes their only
declared owner. The `manifest` entry is removed.

### 4. Backward compatibility

Existing projects work after upgrading, with no command to run first.

| Existing project has | What Shield does |
|---|---|
| A committed `manifest.json` | Ignores it. Never reads, updates or deletes it. The user can delete it. |
| No `manifest.json` | Works. Today `/shield render` fails without one. |
| Older numbered folders: `research/`, `prd/`, `plan/`, `prd-review/`, `plan-review/`, `code-review/` with `{N}-{slug}/` | The index reads them in place. The newest run wins when no flat file exists. |
| Both a flat file and older runs | The flat file wins. |
| `plan-architecture.md` | Still recognised as an architecture document. |
| Only an HTML plan | The index lists it, the dashboard links to it, and `/plan-review` still reads it. |
| Rendered HTML in `outputs/` | Left alone. `/shield render` refreshes it. |
| Scripts passing `--manifest` to `backlog_store.py` | Still accepted. The file's folder is used as the output folder, as today, and a deprecation note goes to stderr. `--output-dir` replaces it. |

- `/shield render` keeps its name and arguments.
- `/shield migrate` stays optional. It still imports old HTML plans, but stops
  generating `index.html` and `manifest.json`, and points to `/shield render`.
- Teammates on an older Shield version may keep updating `manifest.json`. Newer
  versions ignore it, so the two can share a repo.

**Known limit:** a tool outside Shield that reads `manifest.json` still finds the
file, but its contents stop updating.

**Behaviour change:** `/backlog` cleanup will now see plans that a stale manifest
hid. It may remove items on the first run that were already covered by a plan.
The matching rules are unchanged, and removed items still go to the recovery log.

### 5. Setup text

- `/shield init` stops describing `uv` as a PRD renderer dependency.
- `/shield init` stops telling users to commit `outputs/`. That advice
  contradicts the current rule that HTML is a gitignored build artifact.
- The session-start message, README and `artifacts.md` match the new split.

## Testing

- **Separation check:** a script scans `shield/skills/` and `shield/commands/`
  for renderer scripts, the HTML shell, `*_html` keys and `manifest.json`. `render.md`,
  `migrate.md` and the older-HTML fallback in `/plan-review` are exempt. It runs in pre-commit and CI, and fails on today's
  tree before the change.
- **Index:** unit tests for the flat layout, each older layout, mixed layouts,
  HTML-only plans, empty folders and a custom output folder.
- **Compatibility:** a fixture project with older folders and a stale
  `manifest.json` runs through `/backlog` and `/shield render`. The source files
  and the manifest must be byte-for-byte unchanged afterwards.
- **Evals:** plan, PRD and review evals assert that no HTML or `manifest.json` is written. The PRD
  render eval runs `/shield render` explicitly. Per the repo rules, changed
  skills get RED and GREEN runs.
- **Renderer:** Markdown-to-HTML tests pass unchanged. Asset and backlog tests
  move from the manifest file to the index.

## Release

- Branch from `origin/main`. Shield goes from 2.32.0 to 2.33.0.
- The changelog says that HTML no longer refreshes automatically and that
  `/shield render` rebuilds it. It also covers the ignored `manifest.json`, the
  deprecated `--manifest` flag and the first-run cleanup change.

## Left to the builder

- Exact wording in each skill, and how commits are split.
- Where `shield_index` lives, as long as there is one implementation.
- The separation check's patterns, as long as they do not flag Mermaid
  validation or `render_trd_section.py`, which writes Markdown.
