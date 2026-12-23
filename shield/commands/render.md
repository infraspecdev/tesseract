---
name: render
description: Replaced by /shield serve, which shows Shield docs in a local viewer
args: "[docs folder — optional, passed on to /shield serve]"
outputs: []
---

# Render Shield Output

`/shield serve` replaced this command. Shield no longer builds HTML pages.

## Behavior

1. Tell the user that `/shield serve` replaced `/shield render`. It shows the
   same docs in a local viewer that updates as files change.
2. Tell the user which files left by `/shield render` are safe to delete:
   - **HTML pages that contain `data-shield-root=`.** Shield generated these.
     They are in the `outputs/` folders, plus `index.html` at the top of the <!-- render-check: allow -->
     docs folder.
   - **These files at the top of the docs folder:** `manifest.js`, `shield.css`, <!-- render-check: allow -->
     `shield-nav.js` and `shield-dashboard.js`. <!-- render-check: allow -->

   Warn them to keep any HTML file without `data-shield-root=`, also in
   `outputs/`. It may be an original document, and the only copy.
3. Offer two things, and do only what the user accepts:
   - Start the viewer now: follow `/shield serve` with the same folder argument,
     if they gave one: `$ARGUMENTS`
   - List the generated files. Only read: search the docs folder for HTML files
     that contain `data-shield-root=`, and check which of the four files exist.

Delete nothing yourself.
