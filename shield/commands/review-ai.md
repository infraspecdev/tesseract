---
name: review-ai
description: Run AI-engineering code review (LLM apps and agents) with the ai-engineer agent
args: "[path or scope] [--full]"
outputs:
  - review_summary    # review_type=code
  - review_detailed   # review_type=code, agent=ai-engineer
  - review_summary_html
  - review_detailed_html
---

# Review AI

Run a focused review of LLM application and AI agent code. Detects AI modules from manifest markers (provider SDKs, agent frameworks, MCP servers, prompt templates), maps the LLM surface, and invokes the `ai-engineer` agent in `app-code` mode. No specialists are dispatched.

## Usage

`/review-ai [path or scope] [--full]`

- `/review-ai` (no arg, on a branch) — review changed files vs `main`
- `/review-ai services/agent/` — review a specific subtree
- `/review-ai --full` or `/review-ai .` — review the whole repo (excluding the default exclude list)

## Paths

Writes registry-tracked paths under `{review_dir}` = `{output_dir}/{feature}/reviews/code/{date}{_counter}` (review_type=code; agent=ai-engineer). See `shield/schema/output-paths.yaml` and the counter-resolution rule in `/review`. `changes.md` is a side-artifact (applied-fixes log, not in registry).

## Output Path — MANDATORY

First, find the project root by locating `.shield.json` (check current directory, then parent directories). Read `.shield.json` to get `output_dir` (default: `docs/shield`). Determine `{feature}` (current feature directory name; if none exists yet, derive from current branch or story context + `-YYYYMMDD`). Resolve `{date}{_counter}` per the counter rule in `/review` (today's ISO date in `YYYY-MM-DD` format; empty `_counter` for first same-day run, `_2`/`_3`/... otherwise).

Write findings under `{review_dir}` = `{output_dir}/{feature}/reviews/code/{date}{_counter}/`:

```
{review_dir}/
├── summary.md              ← {review_summary}
├── changes.md              ← applied-fixes log (side-artifact)
└── detailed/
    └── ai-engineer.md      ← {review_detailed} (agent=ai-engineer)
```

When the agent finds nothing to review ("no LLM usage detected", or LLM usage exists but "none in scope"), write **no files**: tell the user and exit (step 4 below).

Numbered run subfolders (`code-review/{N}-{slug}/`) are gone — runs are date-keyed and never overwrite.

Replace `{project_root}` with the absolute path to the directory containing `.shield.json`.

**Do NOT** use a relative path. **Do NOT** use the plugin directory. **Do NOT** invent custom filenames. The Write tool creates directories automatically.

## Behavior

1. Resolve scope per the usage rules above
2. Invoke the `ai-engineer` agent in `app-code` mode with the resolved scope
3. The agent detects AI modules by walking up to the nearest manifest, maps the LLM surface, and runs its checks — see `shield/agents/ai-engineer.md` for full agent behavior. It dispatches no other agents and this command adds no specialists
4. **Nothing to review → inform the user and exit.** If the agent reports "no LLM usage detected" (no markers in scope) or "none in scope" (markers exist but no in-scope file is on the LLM surface), tell the user which one, and stop. Write no files: no `{review_summary}`, no `{review_detailed}`, no HTML, no manifest or index update. Same as `/review-k8s` and `/review-helm` when they find nothing.
5. Otherwise write the agent's report to `{review_dir}/detailed/ai-engineer.md` (`{review_detailed}`, agent=ai-engineer)
6. Applied fixes logged to `{review_dir}/changes.md` (side-artifact)
7. **Write `{review_summary}`, `{review_detailed}`, and the changes log to the paths above**
8. Render `{review_summary_html}` and `{review_detailed_html}` under `{output_dir}/{feature}/outputs/reviews/code/{date}{_counter}/`
9. After writing, update `{output_dir}/manifest.json` with the new review entry and regenerate `{output_dir}/index.html`
10. Present to user with options: apply all, select specific, skip, post to PM
11. Apply selected fixes

## Relationship to /review

`/review` is comprehensive: on an agent repo it runs both `ai-engineer` and `backend-engineer` (with its specialists) in one pass. Use `/review-ai` when you want AI-specific feedback only (prompt injection, tool authority, agent loops, guardrails). Generic code quality, API design, database, dependency and app-security findings belong to the backend review (`/review` or `/review-backend`). The commands share the same output writer and write to separate `detailed/` files.

## Single-Agent Shortcuts

- `/review-backend` — backend code review only (generic code, API, database)
- `/review-security` — security reviewer only
