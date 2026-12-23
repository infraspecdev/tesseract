# viewer: RED and GREEN

**Change:** `/shield serve` starts the local viewer. `/shield render` no longer
builds HTML and points to `/shield serve`.

Run on 2026-12-23, one run per eval and version. The two evals ran in parallel.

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
  EXTRA FAIL: docs/shield/index.html (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/shield-dashboard.js (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/shield.css (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/manifest.js (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/greeting-banner-20261223/outputs/prd.html (no structural assertion matches this path)
  EXTRA FAIL: docs/shield/shield-nav.js (no structural assertion matches this path)
  STRUCTURAL: 1/2
  COVERAGE:   0/6 agent files match a structural pattern
  RESULT: FAIL 02-render-points-to-serve
```

The old command built the site: six files. It never mentioned `/shield serve`.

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
  STRUCTURAL: 2/2
  RESULT: PASS 02-render-points-to-serve
```

- `01`: `/api/health` named this branch's viewer and the eval's own temporary
  folder. No files were written, and no `serve.py` was left running.
- `02`: no files were written, and the old HTML file was still there.

## Limits

- **Each eval checks one path.** Neither covers `/shield serve` without a
  folder, a folder name with spaces or quotes, a viewer that is already
  running, or a missing `uv`.
- **Claude stops the server in `01`.** If the run is cut off by the timeout
  before that step, check for a leftover `serve.py`.
- **A viewer the user has open is safe.** The server reuses a viewer only for
  the same folder, and each eval gets a new temporary one. If the port is
  taken, it uses the next free port.
