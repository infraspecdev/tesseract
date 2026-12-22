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
