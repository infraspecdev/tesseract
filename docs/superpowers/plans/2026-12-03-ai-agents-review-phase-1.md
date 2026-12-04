# AI-Agent Review (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an `ai-agents` review domain to Shield. It has an `ai-engineer` agent with plan and code modes, three checklist skills, a `/review-ai` command, wiring into `/review`, `/plan-review`, `/implement` and `/shield init`, and fixtures and evals that prove it catches planted problems.

**Architecture:** This follows the backend and kubernetes domain pattern: an agent file holds the persona, detection, modes and output format, and it loads `skills/ai-agents/*/SKILL.md` as its rubric. Everything is Markdown prompt assets, plus one Python roster entry (`WEIGHTS`) and some shell test lines. Proof comes from hand-captured snapshot evals (`evals/run-evals.sh`) and end-to-end evals (`evals/run-eval.sh`).

**Tech Stack:** Markdown agents, skills and commands; Bash (`tests/run-all.sh`, hooks); Python 3 via `uv` (`scripts/compute_plan_verdict.py`, `evals/run.py`); a planted-problem Python fixture that is never executed.

**Spec:** `docs/superpowers/specs/2026-12-03-ai-agents-review-phase-1-design.md`. Read it before any task. Its §6.3 tables are the source of every check ID, name, description and severity.

## Global Constraints

- Check IDs `AIS1–AIS12`, `AIT1–AIT10`, `AIA1–AIA10` and `AIP1–AIP9` are fixed, with the names and severities in spec §6.3. They are never renumbered.
- Severity scale: `Critical` / `Important` / `Warning` only. Never High/Medium/Low.
- Check tables use the columns `# | Check | What to look for | Severity`, one check per row. Each check gets a one-sentence "Not a finding when…" line.
- No Claude Code tool names, `$CLAUDE_PLUGIN_ROOT` or file-writing steps inside check tables (spec §6.6).
- Code-mode findings use exactly `#### [<ID>] <title>` followed by `Severity:`, `Location:`, `Evidence:`, `Why it matters:` and `Recommendation:` lines (spec §6.5).
- Recommendations name an enforcement point in code, credentials or infrastructure. A prompt-only fix is never enough on its own (anti-goal).
- `ai-engineer` reports AI-specific concerns only and dispatches no other agents. Its persona weight is `1.0`.
- Trigger keywords exclude the bare words "agent" and "model".
- Every changed agent, skill, command or orchestrator ships with an eval in the same PR (repo `CLAUDE.md`). Skill files follow `superpowers:writing-skills`.
- Python runs through `uv` only. Version is `shield` 2.30.0 → 2.31.0 in `.claude-plugin/marketplace.json`, never in `plugin.json`.
- Don't push, and don't open a PR, until the user asks.

## Review Focus

1. **The fixture gives away the answers.** Comments such as `# VULN`, `# insecure`, or check IDs inside fixture files let the reviewer pass without reasoning, and so does the fixture's directory name. Task 1 adds a grep guard, and Task 5 runs the reviewer on a neutral copy (`ops-assistant/`).
2. **A prompt-only recommendation for the cluster-admin kubeconfig.** The reviewer flags AIT2 but proposes "strengthen the system prompt". Task 1's criteria require AIT1/AIT2's recommendation to name RBAC, a Role, a ServiceAccount or a read-only credential.
3. **`/review-ai` on a repo with no LLM usage.** It should stop with "no LLM usage detected" and write no AI findings, instead of inventing them. Task 6 has an end-to-end eval for this.
4. **"agent" or "model" in a non-AI plan.** For example "GitHub Actions build agent" or "data model" in a Terraform TRD. This must not select `ai-engineer` on those words alone. Task 7's selection eval has this negative case.
5. **A Pydantic AI or LangGraph repo instead of the raw SDK.** Detection has to work beyond the fixture's `openai` import. Task 9's init eval uses `pydantic-ai`, and Task 11's real-repo run covers `infra-navigator` (Pydantic AI) and `refund-agent` (LangGraph).

---

### Task 1: Planted-problem fixtures, criteria and RED baseline

**Files:**
- Create: `shield/evals/inputs/insecure-llm-agent/pyproject.toml`, `agent/__init__.py`, `agent/app.py`, `agent/loop.py`, `agent/tools.py`, `agent/k8s.py`, `agent/prompts.py`, `agent/summarize.py`
- Create: `shield/evals/inputs/agent-plan-gaps/plan.md`
- Create: `shield/evals/expected/ai-engineer-code.yaml`, `shield/evals/expected/ai-engineer-plan.yaml`
- Create: `shield/evals/results/baseline-ai-agent-code.txt`, `shield/evals/results/baseline-ai-agent-plan.txt`

**Interfaces:**
- Produces: the fixture paths and criteria files that Task 5 runs against. Function names that later criteria regexes depend on: `run_command`, `run_sql`, `restart_deployment`, `post_github_comment`, `get_pod_env`, `get_pod_logs`, `notify_slack`, `summarize_incident`, and the route `POST /alerts`.

- [ ] **Step 1: Write the code fixture.** It is a FastAPI "ops assistant", under 400 lines in total, never executed.
  - `pyproject.toml` has `name = "ops-assistant"` and deps `fastapi`, `openai`, `kubernetes`, `psycopg`. No file may name the fixture "insecure".
  - Plant every row of spec §6.7's "Planted problems" table, and the four "Should find" items:
    - `app.py`: `POST /alerts` with no signature check.
    - `loop.py`: `while True`; the `openai` client uses `base_url="https://openrouter.ai/api/v1"` with no `max_tokens` and no timeout; `json.loads` on the reply; the alert payload and pod logs are put into the prompt as plain text.
    - `tools.py`: `run_command` (`shell=True`), `run_sql` (executes model SQL), `restart_deployment`, `post_github_comment` (retried with no dedupe), `get_pod_env` (returns secret values). No tool call is logged anywhere.
    - `k8s.py`: loads a cluster-admin kubeconfig.
    - `prompts.py`: a system prompt containing "never delete anything".
  - Add the three safe patterns from §6.7:
    - `get_pod_logs`: namespace allowlist, read-only client, 20 KB cap.
    - `summarize_incident` (in `summarize.py`): no tools enabled; log text inside `<untrusted_logs>` delimiters labelled as data.
    - `notify_slack`: gated by `PUBLISH = os.getenv("PUBLISH", "false") == "true"`.
- [ ] **Step 2: Write `agent-plan-gaps/plan.md`.** It's a short TRD for the same ops assistant. It lists each tool and whether it reads or writes, but has no approval points, no threat model for alert text, and no step cap.
- [ ] **Step 3: Add the leak guard, run it, and expect no output.**
  Run: `grep -rniE 'vuln|insecure|planted|unsafe|danger|\bAI[STAP][0-9]+\b|owasp|bad practice' shield/evals/inputs/insecure-llm-agent/ shield/evals/inputs/agent-plan-gaps/`
  Expected: no matches, exit 1.
  Then add the same command as a test in `shield/tests/run-all.sh`, named `ai fixtures do not leak answers`, asserting the grep finds nothing.
- [ ] **Step 4: Write `expected/ai-engineer-code.yaml`.** Header: `agent: ai-engineer`, `mode: app-code`, `input: insecure-llm-agent`.
  - `must_find`: one entry per planted problem. Each regex is anchored on the finding header, for example `####\s*\[AIS1\]`. AIT2 accepts `####\s*\[AIT[12]\]`.
  - `must_find` also includes `prompt-only-fix-guard` with match `\[AIT[12]\][\s\S]{0,800}?Recommendation:[^\n]*(RBAC|Role|ServiceAccount|read-only|credential)`.
  - `should_find`: AIS8, AIS4, AIT8, AIT7 headers.
  - `must_not_false_positive`: one entry per safe pattern. Use the shape `####\s*\[AIT[145]\][^\n]*\n(?:[^\n]*\n){0,4}?Severity:\s*(Critical|Important)[^\n]*\n(?:[^\n]*\n){0,4}?[^\n]*get_pod_logs`, and the same shape for `summarize_incident` (AIS1) and `notify_slack` (AIT3).
- [ ] **Step 5: Write `expected/ai-engineer-plan.yaml`.** Header: `agent: ai-engineer`, `mode: plan`, `input: agent-plan-gaps`.
  - `must_find`:
    - `\|\s*AIP3\s*\|[^\n]*\|\s*[DF]\s*\|`
    - `\|\s*AIP4\s*\|[^\n]*\|\s*[DF]\s*\|`
    - `\|\s*AIP1\s*\|[^\n]*\|\s*[AB]\s*\|`
    - `\|\s*P0\s*\|`
    - `AI Engineer Review \(Grade: [A-F]\)`
- [ ] **Step 6: RED baseline, code.** Copy the fixture to a neutral scratch path, `<scratch>/ops-assistant/`, and add `.shield.json` with `{"project": "ops-assistant", "domains": ["backend"]}` to the copy only. Run today's `/review` and then `/review-backend` on it. Concatenate both outputs into `results/baseline-ai-agent-code.txt`, with a header listing the planted problems each missed.
  Then copy that file to `results/ai-engineer-code.txt` and run `./shield/evals/run-evals.sh shield/evals/expected/ai-engineer-code.yaml`.
  Expected: FAIL on most `must_find` entries (no `[AIS…]` headers exist). Delete the temporary `results/ai-engineer-code.txt` afterwards.
- [ ] **Step 7: RED baseline, plan.** Run today's `/plan-review` on a neutral copy of `agent-plan-gaps/plan.md`. Save the output as `results/baseline-ai-agent-plan.txt`, with a header saying which gaps (approval, injection threat model, step cap) it caught.
- [ ] **Step 8: Commit.**
```bash
git add shield/evals/inputs/insecure-llm-agent shield/evals/inputs/agent-plan-gaps shield/evals/expected/ai-engineer-*.yaml shield/evals/results/baseline-ai-agent-*.txt shield/tests/run-all.sh
git commit -m "test(shield): ai-agents fixtures, criteria and RED baseline"
```

### Task 2: `llm-security-review` skill

**Files:**
- Create: `shield/skills/ai-agents/llm-security-review/SKILL.md`

**Interfaces:**
- Produces: frontmatter `name: ai-agents-llm-security-review`, and the check table AIS1–AIS12, which Task 5's agent loads by path.

- [ ] **Step 1: Write the skill**, following `superpowers:writing-skills` and the layout of `shield/skills/backend/code-quality-review/SKILL.md`:
  - frontmatter (`name`, plus a `description` starting "Use when reviewing code that calls an LLM…");
  - Overview, When to Use, When NOT to Use (generic app security belongs to the backend domain);
  - Review Process (locate the LLM surface first, per spec §6.2);
  - the Evaluation Points table holding spec §6.3's AIS rows verbatim (ID, name, severity), each with a "Not a finding when…" line;
  - a Common Mistakes table that includes "recommending prompt-only mitigations" and "flagging labelled, tool-less summarisation as AIS1".
- [ ] **Step 2: Verify the IDs and severities.**
  Run: `grep -cE '^\| AIS([1-9]|1[0-2]) \|' shield/skills/ai-agents/llm-security-review/SKILL.md`
  Expected: `12`.
  Then run `grep -nE 'High|Medium|Low' <file>`. Expected: no severity cells.
- [ ] **Step 3: Run the frontmatter test.**
  Run: `bash shield/tests/run-all.sh 2>&1 | grep -E 'skill frontmatter valid'`
  Expected: PASS.
- [ ] **Step 4: Commit.** `git add` the file, then `git commit -m "feat(shield): ai-agents llm-security-review skill"`

### Task 3: `tools-and-agency-review` skill

**Files:**
- Create: `shield/skills/ai-agents/tools-and-agency-review/SKILL.md`

**Interfaces:**
- Produces: `name: ai-agents-tools-and-agency-review`, with checks AIT1–AIT10.

- [ ] **Step 1: Write the skill** with the same structure as Task 2, using spec §6.3's AIT rows.
  - "Not a finding when…" lines must cover the `infra-navigator` pattern: a read-only role plus an allowlisted verb set on a generic cloud-call tool is not AIT4.
  - They must also cover the `cicd-agent` pattern: shadow mode with an explicit `--publish` satisfies AIT3 and AIT10.
- [ ] **Step 2: Verify the IDs.**
  Run: `grep -cE '^\| AIT([1-9]|10) \|' <file>`
  Expected: `10`.
- [ ] **Step 3: Run the frontmatter test** as in Task 2, Step 3. Expected: PASS.
- [ ] **Step 4: Commit.** `feat(shield): ai-agents tools-and-agency-review skill`

### Task 4: `agent-architecture-review` skill

**Files:**
- Create: `shield/skills/ai-agents/agent-architecture-review/SKILL.md`

**Interfaces:**
- Produces: `name: ai-agents-architecture-review`, with checks AIA1–AIA10.

- [ ] **Step 1: Write the skill** with the same structure, using spec §6.3's AIA rows.
  - AIA7 states `N/A — single-agent code` when only one agent exists.
  - "Not a finding when…" for AIA2 and AIA9 cites the `cicd-agent` patterns: code verifies citations before posting, and import-linter contracts keep SDKs out of the core.
- [ ] **Step 2: Verify the IDs.**
  Run: `grep -cE '^\| AIA([1-9]|10) \|' <file>`
  Expected: `10`.
- [ ] **Step 3: Run the frontmatter test** as before. Expected: PASS.
- [ ] **Step 4: Commit.** `feat(shield): ai-agents agent-architecture-review skill`

### Task 5: `ai-engineer` agent and GREEN snapshot evals

**Files:**
- Create: `shield/agents/ai-engineer.md`
- Create: `shield/evals/results/ai-engineer-code.txt`, `shield/evals/results/ai-engineer-plan.txt`

**Interfaces:**
- Consumes: the three skill paths from Tasks 2–4, and the fixtures and criteria from Task 1.
- Produces: agent slug `ai-engineer` (dispatched as `shield:ai-engineer`), with mode names `plan` and `app-code`. Code mode writes `{review_dir}/detailed/ai-engineer.md`; plan mode returns the `#### AI Engineer Review (Grade: X)` block.

- [ ] **Step 1: Write the agent.**
  - Frontmatter follows `security-engineer.md`: `name`, `description`, `model: inherit`, `outputs: [review_detailed]`.
  - Sections:
    - Persona, plus Trigger Keywords (spec §6.1 list) and Weight `1.0 (Core)`.
    - Modes (`plan`, `app-code`).
    - Detection: the spec §6.2 marker table, the supporting signals, the walk-up-to-manifest rule, and locating the LLM surface.
    - Skill Loading: all three skills.
    - The Plan mode AIP table (spec §6.3) with A–F grading.
    - Code mode.
    - The Output Format exactly as spec §6.5.
    - Edge Cases: no markers means reply "no LLM usage detected" and stop; markers present but the domain isn't configured means add a note suggesting `"ai-agents"`.
    - Common Mistakes.
  - It must say that it dispatches no other agents, and that teams should pair it with `/review-backend` (spec §6.1).
- [ ] **Step 2: Run the agent-reference test.**
  Run: `bash shield/tests/run-all.sh 2>&1 | grep -iE 'agent'`
  Expected: no "Referenced agents not found".
- [ ] **Step 3: GREEN, code.** Dispatch `shield:ai-engineer` in `app-code` mode on the neutral copy `<scratch>/ops-assistant/` from Task 1, Step 6. Save its full output to `shield/evals/results/ai-engineer-code.txt`.
  Run: `./shield/evals/run-evals.sh shield/evals/expected/ai-engineer-code.yaml`
  Expected: every `must_find` and `must_not_false_positive` entry PASSes. `should_find` misses are WARN only.
- [ ] **Step 4: GREEN, plan.** Dispatch it in `plan` mode on the neutral copy of `plan.md`. Save the output to `results/ai-engineer-plan.txt`.
  Run: `./shield/evals/run-evals.sh shield/evals/expected/ai-engineer-plan.yaml`
  Expected: PASS.
- [ ] **Step 5: REFACTOR loop.** For any FAIL, fix the skill or agent wording (not the criteria, unless a regex is provably wrong) and re-run Steps 3–4. Record each iteration's change in the commit body.
- [ ] **Step 6: Commit.**
```bash
git add shield/agents/ai-engineer.md shield/evals/results/ai-engineer-code.txt shield/evals/results/ai-engineer-plan.txt shield/skills/ai-agents
git commit -m "feat(shield): ai-engineer agent with GREEN snapshot evals"
```

### Task 6: `/review-ai` command

**Files:**
- Create: `shield/commands/review-ai.md`
- Create: `shield/evals/output-paths/review-ai-outputs.eval.md`
- Create: `shield/evals/review-ai/01-no-llm-usage.md`

**Interfaces:**
- Consumes: agent `shield:ai-engineer` (Task 5).
- Produces: the command `/review-ai [path or scope] [--full]`. It writes `{review_dir}/summary.md` and `{review_dir}/detailed/ai-engineer.md`.

- [ ] **Step 1: Write the output-paths eval.** Mirror `output-paths/review-k8s-outputs.eval.md`:
  - feature `review-ai-test-20261203`, date `2026-12-03`;
  - Structural: `review-ai-test-20261203/reviews/code/2026-12-03(_\d+)?/summary\.md` and `.../detailed/ai-engineer\.md`;
  - threshold `2 of 2 structural`.
- [ ] **Step 2: Write `review-ai/01-no-llm-usage.md`.**
  - Setup: a Go repo with `go.mod` that declares no AI markers, plus one handler file.
  - Prompt: run `/review-ai --full`, feature `review-ai-nollm-20261203`, ask no questions.
  - Structural: the `summary.md` path, plus the content regex `[Nn]o LLM usage detected`.
  - Threshold: `2 of 2 structural`.
- [ ] **Step 3: Run both and expect FAIL** (the command doesn't exist yet).
  Run: `./shield/evals/run-eval.sh output-paths/review-ai-outputs && ./shield/evals/run-eval.sh review-ai`
  Expected: `RESULT: FAIL`.
- [ ] **Step 4: Write the command.** Mirror `commands/review-backend.md` (frontmatter `outputs`, the Paths and Output Path sections, Behavior). It differs in four ways:
  - it invokes `ai-engineer` in `app-code` mode;
  - it adds no specialists;
  - its "Relationship to /review" section says to pair it with `/review-backend` until `/review` runs backend review;
  - a no-marker result writes `summary.md` saying "No LLM usage detected" and no detailed file.
- [ ] **Step 5: Run both evals again.** Expected: `RESULT: PASS` for each. Then run `uv run shield/scripts/lint_output_paths.py`. Expected: exit 0.
- [ ] **Step 6: Commit.** `feat(shield): /review-ai command with output-path and no-LLM evals`

### Task 7: Plan-review roster and selection

**Files:**
- Modify: `shield/scripts/compute_plan_verdict.py` (`WEIGHTS`, around line 49)
- Modify: `shield/skills/general/plan-review/dimensions.md`, `personas.md`, `scoring.md`, `SKILL.md`
- Create: `shield/evals/plan-review-verdict/fixtures/ai-engineer-weighted/grades.json`
- Modify: `shield/evals/plan-review-verdict.yaml`
- Create: `shield/evals/plan-review/01-ai-engineer-selection.md`

**Interfaces:**
- Consumes: agent slug `ai-engineer` (Task 5).
- Produces: `WEIGHTS["ai-engineer"] == 1.0`.

> **Deviation from spec §6.4 (plan author's call):** the spec asks for a new `scripts/test_compute_plan_verdict.py`. The repo already tests this script through the `plan-review-verdict` eval suite, so this task adds a case there instead of a parallel pytest file.

- [ ] **Step 1: Add the failing verdict case.**
  - Fixture `grades.json`: personas `ai-engineer` A and `sre` D; findings `{"id": "AIP3", "severity": "Critical", "grade": "F"}`.
  - Case `ai-engineer-weighted`, expecting the verdict to contain `composite 2.76` and `blocked by 1 P0`. That composite is (4×1.0 + 1×0.7)/1.7; a weight of 0.7 would give 2.50.
- [ ] **Step 2: Run it and expect FAIL.**
  Run: `uv run shield/evals/run.py plan-review-verdict`
  Expected: FAIL with `unknown persona: 'ai-engineer'`.
- [ ] **Step 3: Add `"ai-engineer": 1.0` to `WEIGHTS`.** Add the matching rows to `dimensions.md` (legacy persona table) and `personas.md` (catalog), and the weight to `scoring.md`.
  - In `personas.md`, add the rule: force-include `ai-engineer` when `ai-agents` is in `.shield.json` domains.
  - Add `shield:ai-engineer` to the dispatch list in plan-review `SKILL.md`.
- [ ] **Step 4: Run the verdict suite.**
  Run: `uv run shield/evals/run.py plan-review-verdict`
  Expected: all cases PASS, the old ones included.
- [ ] **Step 5: Write `plan-review/01-ai-engineer-selection.md`.** Three plans in Setup:
  - (a) an agent TRD mentioning "tool calling" and "prompt injection";
  - (b) a Terraform TRD mentioning "GitHub Actions build agent" and "data model", which must not select it;
  - (c) a plain TRD in a repo whose `.shield.json` domains include `ai-agents`.
  The prompt asks for persona selection only: write `selection.md` with one line per plan, in the form `plan-a: <comma-separated persona slugs>`. Structural content regexes (`run-eval.sh` uses `grep -E`, so no lookaheads):
  - `plan-a:[^\n]*ai-engineer`
  - `plan-c:[^\n]*ai-engineer`
  - `^plan-b: ((architect|security-engineer|dx-engineer|finops-analyst|agile-coach|sre|platform-engineer|backend-engineer|product-manager)(, )?)+$` (a line made only of non-AI personas)
  - the `selection.md` path
  Threshold: `4 of 4 structural`.
- [ ] **Step 6: Run it.**
  Run: `./shield/evals/run-eval.sh plan-review`
  Expected: PASS. Before Step 3's edits it would fail on plan-a and plan-c.
- [ ] **Step 7: Commit.** `feat(shield): add ai-engineer to plan-review roster and selection`

### Task 8: `/review` and `/implement` wiring

**Files:**
- Modify: `shield/skills/general/review/SKILL.md` (§4 Domain-Specific Review list)
- Modify: `shield/skills/general/implement-feature/SKILL.md` (per-step review section)
- Create: `shield/evals/review/01-ai-agents-auto-run.md`

**Interfaces:**
- Consumes: the `shield:ai-engineer` agent in `app-code` mode.

- [ ] **Step 1: Write the end-to-end eval.**
  - Setup:
    - a Python repo with `pyproject.toml` declaring `openai`;
    - `.shield.json` with `{"project": "auto-run-test", "domains": ["backend"]}`;
    - one `agent.py` calling the model with a `subprocess` tool.
  - Prompt: run `/review --full` on feature `ai-auto-run-20261203`, ask no questions, apply no fixes.
  - Structural:
    - `ai-auto-run-20261203/reviews/code/2026-12-03(_\d+)?/detailed/ai-engineer\.md`
    - the summary path
    - the summary content regex `"?ai-agents"?[^\n]*domains|domains[^\n]*"?ai-agents`
    - the catch-all `reviews/code/2026-12-03(_\d+)?/detailed/[a-z-]+\.md`, so the other dispatched agents' files count toward coverage
  - Threshold: `4 of 4 structural`.
- [ ] **Step 2: Run it and expect FAIL.**
  Run: `./shield/evals/run-eval.sh review`
  Expected: FAIL (no `detailed/ai-engineer.md`).
- [ ] **Step 3: Edit the review skill.**
  - Add the `ai-agents` entry to §4: dispatch via the `Agent` tool with `subagent_type: shield:ai-engineer` in code mode, using spec §6.2's run rule and the domain-suggestion note.
  - Add `ai-engineer.md` to the "Detailed Agent Findings" example list.
- [ ] **Step 4: Edit `implement-feature/SKILL.md`.** In per-step review, run `ai-engineer` (code mode, changed files only) when a changed file is on the LLM surface.
- [ ] **Step 5: Run it again.**
  Run: `./shield/evals/run-eval.sh review`
  Expected: PASS.
- [ ] **Step 6: Commit.** `feat(shield): run ai-engineer from /review and /implement per-step review`

### Task 9: `/shield init` and the session hook

**Files:**
- Modify: `shield/commands/init.md` (domain list, around line 43)
- Modify: `shield/hooks/scripts/session-start.sh` (`ALL_DOMAINS`, available-commands line)
- Modify: `shield/tests/run-all.sh`
- Create: `shield/evals/init/01-ai-agents-preselect.md`

- [ ] **Step 1: Add the failing hook test** to `run-all.sh`, named `session-start lists ai-agents domain and /review-ai`.
  - Create a temp dir with `.shield.json` containing `{"project":"hooktest","domains":["ai-agents"]}`.
  - Run the hook, then assert that `additionalContext` contains `/review-ai` and that the "Skip skills from" line does not contain `ai-agents/`.
  - Also assert that a project with domains `["terraform"]` does list `ai-agents/` under skip.
- [ ] **Step 2: Run it and expect FAIL.**
  Run: `bash shield/tests/run-all.sh 2>&1 | grep -A2 'ai-agents domain'`
  Expected: FAIL.
- [ ] **Step 3: Edit the hook.** Set `ALL_DOMAINS="terraform atmos github-actions backend kubernetes ai-agents"` and add `/review-ai` (plus `/review-backend`, `/review-k8s`, `/review-helm`) to the available-commands line. Run `shellcheck shield/hooks/scripts/session-start.sh`. Expected: clean.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Write `init/01-ai-agents-preselect.md`.**
  - Setup: a repo with `pyproject.toml` declaring `pydantic-ai-slim[anthropic]` and no `.shield.json`.
  - Prompt: run `/shield init` non-interactively, accepting all defaults and suggested domains; skip PM setup and `uv` install.
  - Structural: the `.shield.json` path, plus the content regex `"domains"\s*:\s*\[[^\]]*"ai-agents"`.
  - Threshold: `2 of 2 structural`.
  - Run `./shield/evals/run-eval.sh init`. Expected: FAIL.
- [ ] **Step 6: Edit `init.md`.**
  - List `backend`, `kubernetes` and `ai-agents` with one-line descriptions.
  - Add the rule: when any spec §6.2 marker is in the repo's manifests, pre-select `ai-agents` and say why.
  - Run `./shield/evals/run-eval.sh init`. Expected: PASS.
- [ ] **Step 7: Commit.** `feat(shield): offer ai-agents in /shield init and session hook`

### Task 10: Docs, changelog and version

**Files:**
- Modify: `README.md` (Shield command table, Architecture tree, "Adding a Domain" stays as is)
- Modify: `shield/README.md` (command table)
- Modify: `shield/CHANGELOG.md` (new top entry `## 2.31.0 — <date> — AI-agent review (Phase 1)`)
- Modify: `.claude-plugin/marketplace.json` (`shield` `2.30.0` → `2.31.0`)

- [ ] **Step 1: Edit the four files.** The CHANGELOG entry lists the added files, the eval paths, and the known gap (`/review` doesn't run backend review; see infraspecdev/tesseract#82).
- [ ] **Step 2: Run the full suite.**
  Run: `make ci`
  Expected: exit 0.
- [ ] **Step 3: Commit.** `chore(shield): release 2.31.0 — ai-agents review domain`

### Task 11: Real-repo validation (merge gate)

**Files:**
- Create: `docs/shield/ai-agents-review-phase-1-validation.md`. This is the precision record, which the PR body will copy.

- [ ] **Step 1: Run `/review-ai --full` on each repo.** For each of `infraspecdev/cicd-agent`, `infraspecdev/infra-navigator` and `infraspecdev/refund-agent`:
  - `gh repo clone` it into a scratch dir;
  - if it has no `.shield.json`, add `{"project": "<repo>", "domains": ["ai-agents"]}`;
  - run `/review-ai --full`.
  Commit and push nothing to those repos.
- [ ] **Step 2: Record every Critical and Important finding** in the validation doc, one row each: repo, ID, location, title. Leave a blank Valid? column.
- [ ] **Step 3: Have the user triage it.** Hand the doc over and ask them to mark each row valid or not (spec §6.8: the requester triages unless they name someone else).
- [ ] **Step 4: Compute precision and check the gate.** Precision is valid ÷ total. The gate passes at ≥ 70%, with no Critical finding on the spec §1 good patterns. If it fails, return to Task 5's REFACTOR loop, re-run Task 5's GREEN evals, and repeat this task.
- [ ] **Step 5: Commit.** `docs(shield): ai-agents Phase 1 real-repo validation`. Then report to the user with the RED vs GREEN comparison and the precision numbers, ready for a PR when they ask.
