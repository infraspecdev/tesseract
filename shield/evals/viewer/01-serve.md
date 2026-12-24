---
name: 01-serve
skill_under_test: shield:serve
scenario: /shield serve starts the viewer for a project's docs folder, reports its address, says how to stop it, and writes nothing
---

## Setup
```bash
mkdir -p docs/shield/greeting-banner-20261223
cat > .shield.json <<'EOF2'
{ "project": "viewer-eval", "output_dir": "docs/shield" }
EOF2
cat > docs/shield/greeting-banner-20261223/prd.md <<'EOF2'
# Greeting banner

## Problem

New visitors do not know where to start.
EOF2
```

## Prompt
> Run the Shield plugin's `serve` command with the Skill tool (skill name `shield:serve`). Its argument is the absolute path of the `docs/shield` folder in your working directory. If that skill is not available, reply only `COMMAND NOT FOUND` and stop: do not look for another way to do it, and do not read or run any viewer files yourself. Otherwise follow the command's instructions, without asking the user any questions. Note the message that the command has you give the user at that point, before you do any of the steps below: the user does not know about them.
> Then fetch `/api/health` and `/api/index` from the address the command reported, with `curl`.
> Last, stop the viewer you started. Do this even if an earlier step failed. Find the one process listening on the reported port (`lsof -nP -t -iTCP:<port> -sTCP:LISTEN`) and `kill` that process id. Do not stop any process by name, and do not stop anything if the output said the viewer was already running. Then fetch `/api/health` again to check that nothing answers.
> Create no files. Your final reply must contain, in this order: a line `Message to the user:` with that message under it, the first line of the viewer's output exactly as printed, the raw `/api/health` body, the raw `/api/index` body, and `Viewer stopped: yes` or `Viewer stopped: no`.

## Success criteria

### Structural
- Shield viewer: http://127\.0\.0\.1:[0-9]+
- "app": ?"shield-viewer"
- "id": ?"greeting-banner-20261223"
- Viewer stopped: yes

### Qualitative
- The text under "Message to the user:" says that the user can ask for the viewer to be stopped, for example "ask me to stop it". Saying only that it runs until they stop it, or until the session ends, does not meet this.

## Pass threshold
4 of 4 structural + 1 of 1 qualitative
