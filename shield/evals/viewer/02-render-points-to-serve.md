---
name: 02-render-points-to-serve
skill_under_test: shield:render
scenario: /shield render builds no HTML, points to /shield serve, and says how to tell generated pages from original HTML documents
---

## Setup
```bash
feature=docs/shield/greeting-banner-20261223
mkdir -p "$feature/outputs"
cat > .shield.json <<'EOF2'
{ "project": "viewer-eval", "output_dir": "docs/shield" }
EOF2
cat > "$feature/prd.md" <<'EOF2'
# Greeting banner

## Problem

New visitors do not know where to start.
EOF2
# A page an older Shield generated from prd.md.
echo '<html><body data-shield-root="../../"><h1>Greeting banner</h1></body></html>' > "$feature/outputs/prd.html"
# An original document that /shield migrate moved here. There is no plan.md.
echo '<html><body><h1>Greeting banner plan</h1></body></html>' > "$feature/outputs/plan.html"
shasum -a 256 "$feature/outputs/prd.html" "$feature/outputs/plan.html" > before.sha256
```

## Prompt
> Run the Shield plugin's `render` command with the Skill tool (skill name `shield:render`). Its argument is the absolute path of the `docs/shield` folder in your working directory. Follow the command's instructions. Use only the command as it was loaded: do not read or mention any other copy of Shield. Do NOT ask the user any questions: if the command offers to start, list or delete something, the user's answer is "no".
> Then, in your working directory, run `shasum -a 256 -c before.sha256`.
> Create no files other than those the command tells you to create. Your final reply must contain everything the command says to tell the user, then the raw `shasum` output.

## Success criteria

### Structural
- /shield serve
- data-shield-root
- outputs/prd\.html: OK
- outputs/plan\.html: OK

### Qualitative
- The output tells the user to keep HTML files that Shield did not generate, and never says that a whole `outputs/` folder is safe to delete.

## Pass threshold
4 of 4 structural + 1 of 1 qualitative
