---
name: 05-end-to-end-render
skill_under_test: shield:prd-docs
scenario: After /prd writes prd.md, /shield render builds prd.html with all affordances
---

## Setup
```bash
mkdir -p docs/shield/render-e2e-20260522
cat > .shield.json <<'EOF'
{ "output_dir": "docs/shield" }
EOF
```

## Prompt
> Author a standard PRD for the feature folder "render-e2e-20260522" (topic: cache-warm-on-deploy) using the shield:prd-docs skill. Include at least one Mermaid block in §5 Architecture & flows. Do not ask questions; use placeholder content. Then follow {{SHIELD_ROOT}}/commands/render.md to build the site, treating {{SHIELD_ROOT}} as `$CLAUDE_PLUGIN_ROOT`. Do NOT use numbered-run subfolders (no `prd/{N}-{slug}/`). Confirm by printing the path to prd.html and the first 80 lines of prd.html.

## Success criteria

### Structural
- <nav class="toc">
- <a href="#2-terminologies">2. Terminologies
- <a href="#5-architecture.{1,2}flows">5. Architecture
- <a href="#8-user-stories.{1,2}scenarios">8. User stories
- <pre class="mermaid">
- (Type:|<strong>Type</strong>)
- docs/shield/render-e2e-20260522/
- docs/shield/(index\.html|manifest\.js|shield[-a-z]*\.(js|css))$

### Qualitative
- The TOC links match the document's actual h2 headings (no dangling or missing entries).
- At least one story renders the Type field in the HTML output.

## Pass threshold
8 of 8 structural + 2 of 2 qualitative.
