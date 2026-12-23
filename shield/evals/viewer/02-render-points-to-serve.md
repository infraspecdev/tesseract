---
name: 02-render-points-to-serve
skill_under_test: shield:render
scenario: /shield render builds no HTML, points to /shield serve, and leaves old generated HTML alone
---

## Setup
```bash
mkdir -p docs/shield/greeting-banner-20261223/outputs
cat > .shield.json <<'EOF2'
{ "project": "viewer-eval", "output_dir": "docs/shield" }
EOF2
cat > docs/shield/greeting-banner-20261223/prd.md <<'EOF2'
# Greeting banner

## Problem

New visitors do not know where to start.
EOF2
echo '<p>Built by an older Shield.</p>' > docs/shield/greeting-banner-20261223/outputs/from-older-shield.html
```

## Prompt
> Run the Shield plugin's `render` command with the Skill tool (skill name `shield:render`). Its argument is the absolute path of the `docs/shield` folder in your working directory. Follow the command's instructions. Do NOT ask the user any questions: if the command offers to start or delete something, the user's answer is "no".
> Then list the files under `docs/shield` with `find`.
> Create no files other than those the command tells you to create. Your final reply must contain everything the command says to tell the user, then the file list.

## Success criteria

### Structural
- /shield serve
- outputs/from-older-shield\.html

## Pass threshold
2 of 2 structural
