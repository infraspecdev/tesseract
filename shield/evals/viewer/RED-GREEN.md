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

## Limits

- **Each eval checks one path.** Neither covers `/shield serve` without a
  folder, a folder name with spaces, quotes or a leading `-`, a viewer that is already
  running, or a missing `uv`.
- **Claude stops the server in `01`.** If the run is cut off by the timeout
  before that step, check for a leftover `serve.py`.
- **A viewer the user has open is safe.** The server reuses a viewer only for
  the same folder, and each eval gets a new temporary one. If the port is
  taken, it uses the next free port.
