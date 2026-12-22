# Shield: move HTML rendering out of the core skills

**Date:** 2026-12-22
**Status:** Awaiting approval
**Scope:** PR 1 of 2. PR 2 adds `/shield serve`, a local React viewer.

## Intent

Skills should author and review documents. Viewing those documents is a
separate job. Today the PRD, plan, review and implement skills all carry
rendering steps, so the viewer cannot change without editing every one of them.

PR 1 removes that coupling. PR 2 can then replace the viewer without touching
the core skills.

## Goals

- Skills and commands write Markdown and JSON only.
- `/shield render` is the only thing that produces HTML.
- `manifest.json` stays correct after every skill run.
- CI fails if rendering creeps back into a skill or command.

## Non-goals

- Changing how the HTML looks or how the renderer works.
- Building `/shield serve`, or deleting the renderer. Both are PR 2.
- Changing the manifest schema. Review entries keep pointing at
  `outputs/**/summary.html` until PR 2, because the current dashboard uses them.

## Anti-goals

- Hiding the coupling somewhere else, such as a hook that renders automatically.
- Weakening Mermaid validation. It protects the Markdown, so it stays.

## Approaches

| Approach | Trade-off | Outcome |
|---|---|---|
| **`/shield render` is the only renderer** | HTML does not refresh by itself until PR 2 | **Proposed** |
| Render from a hook after each write | Pages stay fresh, but the coupling is hidden and `serve` makes it redundant | Rejected |
| Move rendering to its own plugin | Clean boundary, but one more install for code PR 2 deletes | Rejected |

## Design

### 1. Skills and commands

Remove the render steps, `*_html` outputs, `index.html` regeneration and
HTML-related "done" checks from:

- **Skills:** `prd-docs`, `plan-docs`, `prd-review`, `plan-review`, `review`,
  `implement-feature`, `research`, `summarize`, including their templates.
- **Commands:** `prd`, `plan`, `prd-review`, `plan-review`, `implement`,
  `pm-sync`, `analyze-plan`, `review` and every `review-*` command.
- **Shared docs:** `manifest-schema.md` keeps the manifest contract and loses its
  HTML shell, navigation and dashboard sections.

A skill that finishes a document may mention `/shield render` as the way to view
it. It must not run it.

### 2. Manifest updates

`manifest.json` stays because the backlog feature reads it for status badges and
pruning.

The documented update command does not work. It runs `migrate_outputs.py`
without `--apply`, which is a dry run and writes no manifest. Adding `--apply`
would also move files.

Add `shield/scripts/write_manifest.py --output-dir DIR [--feature NAME]`:

- It rebuilds the manifest from the folders, reusing `build_manifest()`.
- It never moves or renames files.
- `updated` changes only for the named feature and for features whose entry
  changed. Other timestamps are preserved, which avoids noisy diffs.

Every skill calls this one script instead of editing the manifest by hand.

If `uv` is missing, the skill still finishes and says the manifest was not
refreshed. `/prd` no longer stops to offer a `uv` install for rendering.

### 3. Path registry

The `*_html` entries stay in `output-paths.yaml`. `render.md` becomes their only
declared owner.

### 4. HTML as input

- `/plan-review` no longer falls back to Shield's own rendered HTML.
- A user can still pass an HTML document from elsewhere to a review.
- `/shield migrate` still imports old HTML plans. It stops generating
  `index.html` and points to `/shield render`.

### 5. Setup text

- `/shield init` stops describing `uv` as a PRD renderer dependency.
- `/shield init` stops telling users to commit `outputs/`. That advice
  contradicts the current rule that HTML is a gitignored build artifact.
- The session-start message, README and `artifacts.md` match the new split.

## Testing

- **Separation check:** a script scans `shield/skills/` and `shield/commands/`
  for renderer scripts, the HTML shell and `*_html` keys. `render.md` and
  `migrate.md` are exempt. It runs in pre-commit and CI, and fails on today's
  tree before the change.
- **Manifest script:** unit tests for a new feature, a removed feature,
  preserved timestamps, and no files moved.
- **Evals:** plan, PRD and review evals assert that no HTML is written. The PRD
  render eval runs `/shield render` explicitly. Per the repo rules, changed
  skills get RED and GREEN runs.
- **Renderer:** existing renderer tests pass unchanged.

## Release

- Branch from `origin/main`. Shield goes from 2.32.0 to 2.33.0.
- The changelog says that HTML no longer refreshes automatically and that
  `/shield render` rebuilds it.

## Left to the builder

- Exact wording in each skill, and how commits are split.
- The separation check's patterns, as long as they do not flag Mermaid
  validation or `render_trd_section.py`, which writes Markdown.
