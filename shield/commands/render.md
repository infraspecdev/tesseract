---
name: render
description: Replaced by /shield serve, which shows Shield docs in a local viewer
args: "[docs folder — optional, passed on to /shield serve]"
outputs: []
---

# Render Shield Output

`/shield serve` replaced this command. Shield no longer builds HTML pages.

## Behavior

1. Run nothing. Tell the user:
   - `/shield serve` replaced `/shield render`. It shows the same docs in a
     local viewer that updates as files change.
   - HTML that an older Shield built is no longer used. They can delete it: the
     `outputs/` folders inside the docs folder. Do not delete it yourself.
2. Offer to start the viewer now. If the user says yes, follow `/shield serve`
   with the same folder argument, if they gave one: `$ARGUMENTS`
