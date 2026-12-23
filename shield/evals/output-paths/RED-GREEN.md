# Output paths: rendering moved out of the skills (2.33.0)

## Render parity

Before any skill lost its render steps, the folder-based `/shield render` was
compared with Shield 2.32.0. Each version built its own copy of the same
sources. The 2.32.0 copy got a freshly built manifest, so a stale one could not
hide a gap.

| Source | 2.32.0 pages | New pages | Missing | Changed | Missing links | Dead links |
|---|---|---|---|---|---|---|
| This repo's `docs/shield` | 55 | 58 | 0 | 0 | 0 | 0 |
| `examples/python-api` (numbered folders) | 2 | 11 | 0 | 0 | 0 | 0 |

- **Added in this repo:** three LLD pages, which 2.32.0 never rendered.
- **Added in the example:** its older plan and code reviews, plus a link to its
  HTML-only plan.
- **HTML the skills had already written:** all 55 pages on disk were
  byte-identical to the new output.
- **Render commands in the skills:** every source, target and title they name
  has a matching rule in `shield/scripts/site_pages.py`.

## RED and GREEN

Run on 2026-12-22 with `EVAL_PLUGIN_DIR`. RED loads Shield 2.32.0. GREEN loads
this branch. "Extra files" are files no pattern in the eval expects. HTML and
`manifest.json` count as extra since this change.

| Eval | RED | Extra files in RED | GREEN | Extra files in GREEN |
|---|---|---|---|---|
| `plan-outputs` | FAIL | 8: 7 site files and `trd.md` | PASS 4/4 | 0 |
| `prd-outputs` | FAIL | 7: site files and `manifest.json` | PASS 2/2 | 0 |
| `prd-review-outputs` | FAIL | 8: site files and `manifest.json` | PASS 5/5 | 0 |
| `plan-review-outputs` | FAIL | 11: 8 site files, `manifest.json`, `grades.json` and `source-plan.md` | PASS 5/5 | 0 |
| `review-outputs` | PASS 2/2 | 0 | PASS 2/2 | 0 |
| `prd-docs/05-end-to-end-render` | not run | – | PASS 8/8 and 2/2 | 0 |

Limits:

- **`review-outputs` passed before the change.** It guards against a
  regression but does not show that the change had an effect.
- **Two file lists were stale and changed between RED and GREEN.** `/plan`
  writes `trd.md`, not `plan-architecture.md`, and `/plan-review` also writes
  `source-plan.md` and `grades.json`. Both evals would still have failed in RED
  on HTML alone. The `plan-outputs` prompt changed by that one file name.
- **One run per eval.**

## After the branch review

`/shield migrate` copied legacy HTML into `outputs/`, which is gitignored, so
the copies could never be committed. They now go to `plan/1-migrated/`.

| Eval | RED (before the fix) | GREEN |
|---|---|---|
| `migrate-outputs` | FAIL 2/3, architecture HTML in `outputs/` | PASS 3/3 |

The remaining output-path evals ran GREEN only, one run each, with no extra
files: `analyze-plan`, `research`, `implement`, `pm-sync`, `review-ai`,
`review-backend`, `review-cost`, `review-helm`, `review-k8s`,
`review-security` and `review-well-architected`. They guard against
regressions; they have no RED run.

`/prd-review` offered to convert the enhanced PRD back to HTML. It no longer
does. The new `prd-review-html-source` eval reviews an HTML PRD and asks for the
original format.

| Eval | RED (before the fix) | GREEN |
|---|---|---|
| `prd-review-html-source` | FAIL, wrote `enhanced-prd.html` | PASS 5/5 |
| `prd-review-outputs` | see above | PASS 5/5, rerun |
