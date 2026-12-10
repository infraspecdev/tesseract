---
name: init
description: Set up Shield for a new project — creates .shield.json and ~/.shield/ config structure
# No outputs declared: init writes .shield.json, .gitignore patterns, and
# ~/.shield/<project>/ at the repo and user-home roots — all outside the
# shield output_dir registry scope. The {output_dir}/{feature}/... files
# are produced by /research, /prd, /plan, etc., not by init.
---

# Shield Init

Set up Shield for this project. If this is a fresh setup, create configuration from scratch. If old plugins are detected, suggest running `/shield migrate` instead.

## Steps

1. **Check for existing setup**
   - If `.shield.json` already exists, show current config and ask if user wants to reconfigure
   - If old plugin config is detected (`sprint-planner.json`, `claude/infra-review/`), suggest `/shield migrate` instead
   - If `shield/plan.json` exists (old single-plan path), offer to migrate it to `{output_dir}/{feature}/plans/` — derive name from the `project` or `phase` field in the JSON

1a. **Check runtime dependencies (`uv`)**
   - Run `command -v uv` to detect uv. If found, skip this step.
   - If missing, tell the user: "Shield uses `uv` to run two things on demand: the PRD HTML renderer (every `/prd`), and the PM adapter MCP servers (every `/pm-sync`, if configured). uv is not currently on your PATH."
   - Offer to install it now:
     ```
     Install uv automatically? (y/n)
       [y] Run: curl -LsSf https://astral.sh/uv/install.sh | sh
       [n] Skip — Shield will still init, but /prd will fail until uv is installed
     ```
   - If user says yes:
     - Run the installer via Bash: `curl -LsSf https://astral.sh/uv/install.sh | sh`
     - Confirm: `command -v uv` (the installer adds `~/.local/bin` to PATH for new shells; in the current shell, prefix with `export PATH="$HOME/.local/bin:$PATH"` for the verification)
     - Tell the user: "uv installed at `~/.local/bin/uv`. New terminal sessions will pick it up automatically."
   - If user says no, continue with init but record this — at step 8 (summary), include a clear warning:
     ```
     ⚠ uv not installed. /prd will fail when rendering prd.html.
       Install when ready: curl -LsSf https://astral.sh/uv/install.sh | sh
     ```

2. **Gather project info**
   - Ask for project name (default: repo directory name)
   - Ask for output directory (default: `docs/shield`). This is where all Shield artifacts go.
   - Ask for active domains — show available options:
     - `terraform` — Terraform/HCL infrastructure
     - `atmos` — Atmos stack management
     - `github-actions` — CI/CD workflows
     - `backend` — Backend application code (Java, Kotlin, Python, Node/TypeScript, Go)
     - `kubernetes` — Kubernetes manifests, Helm charts, Kustomize overlays
     - `ai-agents` — LLM-powered apps and agents (model calls, tools, MCP servers, prompts)
   - **Pre-select `ai-agents`** when the repo's manifests declare any LLM marker, and tell the user why (name the manifest and the marker found). Check `pyproject.toml`, `requirements*.txt`, `setup.py`, `Pipfile`, `package.json`, `go.mod`, `pom.xml`, `build.gradle*`, plus a `.mcp.json` file or a `prompts/` directory of prompt templates. Markers are the dependency names in the table in `agents/ai-engineer.md` (for example `anthropic`, `openai`, `litellm`, `langchain*`, `pydantic-ai*`, `@anthropic-ai/sdk`, `github.com/openai/openai-go`, `langchain4j`, `spring-ai`). Match dependency names in manifests only; do not trigger on the words "agent" or "model" appearing in code or docs.
   - Allow multiple selections
   - Ask about reviewer preferences (optional):
     - `auto_select` — auto-pick reviewers based on content (default: true)
     - `always_include` — reviewers that always run (e.g., `["security"]`)
     - `never_include` — reviewers to skip

3. **Create `.shield.json`** in the repo root:
   ```json
   {
     "project": "<project-name>",
     "output_dir": "docs/shield",
     "domains": ["<selected-domains>"],
     "reviewers": {
       "auto_select": true,
       "always_include": ["security"],
       "never_include": []
     }
   }
   ```

4. **Add gitignore patterns** to the project's `.gitignore`:
   ```gitignore
   # Shield transient session artifacts (research workflow leftovers)
   **/docs/shield/*/.session-transcript.md

   # Shield render build artifacts (intermediate shell HTML, deleted after render)
   **/docs/shield/*/*.shell.html
   ```
   - If the user specified a custom `output_dir`, use that instead of `docs/shield` in the patterns
   - If `.gitignore` doesn't exist, create it
   - If the patterns already exist, skip
   - The new layout commits source files (`prd.md`, `plan.md`, `plan-architecture.md`, `research.md`) and rendered HTML under `outputs/` — these should be tracked, not ignored
   - Reviews under `reviews/{prd,plan,code}/{date}/` are per-run snapshots; users may opt to gitignore them depending on their workflow (not gitignored by default)
   - Legacy `plan-review/{N}-{slug}/` and `code-review/{N}-{slug}/` patterns are gone — do NOT add them

5. **Create `~/.shield/` directory structure**:
   ```bash
   mkdir -p ~/.shield/projects/<project-name>/runs
   ```

6. **Ask for PM tool preference** (clickup / github / jira / none / skip for now)

7. **If PM tool selected:**
   - If `clickup` selected:
     - Ask for workspace details (workspace_id, space_id, project_prefix)
     - Create `~/.shield/projects/<project-name>/pm.json`
     - Ask for API token and save to `~/.shield/credentials.json`
   - If `github` selected:
     - Ask: repo owner (e.g. "infraspecdev"), repo name, GitHub Projects v2 project number
     - Create `~/.shield/projects/<project>/pm.json`:
       ```json
       {
         "adapter": "github",
         "adapter_mode": "hybrid",
         "owner": "<owner>",
         "repo": "<repo>",
         "project_number": <number>,
         "naming": { "story_format": "[{epic_id}] {name}" }
       }
       ```
     - Ask: "Do you have a GitHub token, or should we use `gh` CLI auth?"
       - If token provided: save to `~/.shield/credentials.json` under `github.api_token`
       - If gh CLI: no token needed — adapter calls `gh auth token` automatically
   - If `uv` is not on PATH and PM tool requires it, offer install instructions:
     ```
     PM adapter requires uv (Python package manager).
     Install: curl -LsSf https://astral.sh/uv/install.sh | sh
     Or skip PM setup for now — you can configure it later.
     ```
   - **Register the PM adapter MCP server:**
     - Read `${CLAUDE_PLUGIN_ROOT}/adapters/<pm-tool>/.mcp.json` to get the server entries
     - Merge those entries into `${CLAUDE_PLUGIN_ROOT}/.mcp.json` → `mcpServers` object
     - Tell the user: **"Reload the Shield plugin to start the PM adapter: `/plugin update shield@tesseract`"**

8. **Show summary** of what was created:
   ```
   Shield initialized for project: <name>

   Created:
     ✓ .shield.json (project config, output_dir: docs/shield)
     ✓ .gitignore patterns for ephemeral review output
     ✓ ~/.shield/projects/<name>/pm.json (PM config)
     ✓ PM adapter MCP server registered

   ⚠ Reload the Shield plugin to start the PM adapter:
     /plugin update shield@tesseract

   Enable auto-updates:
     /plugin update --auto-update shield@tesseract

   Next: try /research or /plan to start your workflow
   ```

## Important
- Do NOT create `.shield.json` without user confirmation
- Do NOT overwrite existing `.shield.json` — merge if it exists
- Do NOT store API tokens in `.shield.json` — credentials go in `~/.shield/credentials.json` only
- Validate all inputs against the JSON schemas in `${CLAUDE_PLUGIN_ROOT}/schemas/`
