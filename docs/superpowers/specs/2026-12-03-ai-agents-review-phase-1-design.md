# AI-agent review for Shield — Phase 1 design

Date: 2026-12-03. Status: draft for approval.

## 1. Intent

Infraspec teams are building many LLM agents: CI/CD failure diagnosis (`cicd-agent`), alert and
root-cause agents (`alert-agent`, `rca-agent`, `alert-debugger`), infrastructure Q&A
(`infra-navigator`), refund and support bots (`refund-agent`, `chat-support-demo-service`),
classification (`augur-api`). Shield is the review toolkit those teams use, and its reviewers are
also being ported into `reviewer-agent` (a Pydantic AI port that names Shield 2.30.0 as its source
of truth).

Today Shield reviews an agent repo as a plain Python or Node backend. It has no check for prompt
injection, tool permissions, human approval, loop limits or agent architecture. `security-engineer`'s
app-code mode is marked "Deferred to v2". So the risks that matter most for these agents are not
reviewed at all.

Phase 1 adds an `ai-agents` domain so Shield reviews LLM applications for **safety, tool use and
architecture**, at plan time and at code time, and proves the reviewer catches planted problems.

### What the target repos look like (surveyed 2026-12-03)

- All Python 3.12+, FastAPI, uv. Frameworks vary: raw `anthropic`/`openai` SDKs, `pydantic-ai`,
  `langgraph`/`langchain-core`, `mcp`, HolmesGPT. Models are reached directly, through OpenRouter, or
  through Ollama.
- Tools reach real systems: Kubernetes, AWS (boto3), Neo4j, GitHub (comments, draft PRs), MikroTik.
- Langfuse and OpenTelemetry (OpenInference, `gen_ai.*` spans) are near-universal.
- Good patterns already exist and the reviewer must recognise them, not flag them:
  - `cicd-agent`: code collects evidence, the model explains it in strict JSON with citations, code
    verifies citations, secrets and edits before posting. Read-only cluster RBAC. Shadow mode by
    default (`--publish` to post). Import-linter contracts keep SDKs out of the core.
  - `infra-navigator`: read-only at every layer (IAM role, code rules, Neo4j sessions), `max_steps`,
    oversize tool results refused, every question and tool call audited with token cost.

## 2. Goals, non-goals, anti-goals

**Goals**

1. A team running `/review` or `/review-ai` on an agent repo gets findings on prompt injection,
   unsafe output handling, secrets and personal data in context, unbounded consumption, tool
   permissions, human approval, open-ended tools, loop termination and the code/model boundary.
2. A team running `/plan-review` on an agent's TRD or plan gets a graded AI-engineer section that
   catches missing approval points, missing threat model for untrusted inputs and missing limits
   before code exists.
3. Shield recognises an AI-agent repo from its dependencies and suggests the domain at `/shield init`.
4. A planted-problem fixture plus snapshot evals show what the reviewer catches and what it must not
   flag.
5. The checklists are written so they port to `reviewer-agent` without rework (section 6.6).

**Non-goals (later phases)**

- Eval-suite, observability and LLM-cost review skills (Phase 2).
- PRD and TRD template changes, AI archetypes in `story-coverage`, PRD-review dimensions (Phase 2).
- Semgrep rules for LLM patterns (Phase 2).
- Porting into `reviewer-agent` (separate change, after Phase 1 has run on real repos).
- Reviewing Claude Code plugins, skills and MCP servers as products (Phase 3).
- Framework-specific skills (LangGraph, Pydantic AI, LangChain). Phase 1 is framework-agnostic; the
  agent may name framework idioms as examples only.
- Implementing `security-engineer`'s app-code mode.

**Anti-goals** (failure even if it technically works)

- **Noise.** Flagging every LLM call, every f-string prompt or every tool. A finding needs a concrete
  path from untrusted input or model output to harm. Unclear cases are Warnings, not Criticals.
- **Prompt-only fixes.** Recommending "add 'ignore malicious instructions' to the system prompt" as
  a sufficient mitigation. Recommendations must name an enforcement point in code, credentials or
  infrastructure. Prompt hardening may be mentioned only as defence in depth.
- **Duplicating backend-engineer.** Generic code quality, API design and database findings belong to
  the backend domain. `ai-engineer` reports only AI-specific concerns.
- **Framework lock-in.** Checks phrased so they only make sense in one framework.

## 3. Constraints

- **Follow Shield's existing domain pattern** (backend and kubernetes precedents): agent file in
  `agents/`, skills in `skills/<domain>/`, command in `commands/`, and the roster edits those domains
  needed (section 6.4).
- **The change-amplification refactor is in flight** (`docs/shield/skill-change-amplification-20260617/`).
  It will move the persona roster and namespace to single homes. Phase 1 adds the new persona the
  current way, in every place the roster is listed today, so the refactor absorbs it like any other
  persona. Do not invent a new registry here.
- **Port-readiness for `reviewer-agent`:** stable check IDs, severities on Shield's agent scale, one
  check per table row (section 6.6).
- **Snapshot evals are captured by hand** (`evals/run-evals.sh`): someone runs the agent on the
  fixture, saves the output under `evals/results/`, and regexes grade it. CI does not run agents.
- **Release policy:** bump `shield` in `.claude-plugin/marketplace.json` (2.30.0 → 2.31.0) and add a
  CHANGELOG entry.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | New `ai-agents` domain: one `ai-engineer` agent with plan and code modes, three skills under `skills/ai-agents/`, a `/review-ai` command, wired into `/review`, `/plan-review` and `/shield init`. | Most new files (~10). Gives plan-time review, a separate AI section in reports, and a direct port (one persona + three domain files). |
| B | Add AI sections to `security-engineer` and `architect`. | Fewest files, but `security-engineer` has no app-code mode for the checks to live in, both agents are AWS/Terraform-centred, findings scatter across two reports, triggers depend on infra keywords. Hard to port. |
| C | Skills only, loaded by `backend-engineer` when AI dependencies are present (like the Spring skills). | Smallest change, reuses routing. But `backend-engineer` has no plan mode, so nothing is caught at design time; AI findings are buried in the backend report; no AI-only run. |

Chosen: **A**, by the requester on 2026-12-03, because the costliest agent risks (write access to
GitHub, live AWS and Kubernetes calls) are cheapest to catch at plan time and only A reviews plans.
Scope decision by the requester: **Shield only in Phase 1; port to `reviewer-agent` later.**

## 5. What gets built

```
shield/
├── agents/ai-engineer.md                                  NEW  persona, detection, plan + code modes
├── skills/ai-agents/
│   ├── llm-security-review/SKILL.md                       NEW  checks AIS1–AIS12
│   ├── tools-and-agency-review/SKILL.md                   NEW  checks AIT1–AIT10
│   └── agent-architecture-review/SKILL.md                 NEW  checks AIA1–AIA10
├── commands/review-ai.md                                  NEW  /review-ai
├── evals/inputs/insecure-llm-agent/                       NEW  planted-problem code fixture
├── evals/inputs/agent-plan-gaps/                          NEW  planted-gap plan fixture
├── evals/expected/ai-engineer-code.yaml                   NEW  snapshot criteria (code mode)
├── evals/expected/ai-engineer-plan.yaml                   NEW  snapshot criteria (plan mode)
├── evals/output-paths/review-ai-outputs.eval.md           NEW  path eval, like review-k8s-outputs
└── (roster edits in existing files — section 6.4)
```

## 6. Design

### 6.1 `ai-engineer` agent

Frontmatter follows `security-engineer.md` (`name`, `description`, `model: inherit`,
`outputs: [review_detailed]`). Sections: Persona, Trigger Keywords, Weight, Modes, Detection,
Skill Loading, Plan mode, Code mode, Output Format, Edge Cases, Common Mistakes.

- **Persona:** a senior engineer who has shipped tool-using LLM agents to production and reviewed
  them for safety. Treats every model output and every tool result as untrusted input.
- **Weight:** 1.0 (Core), same as `backend-engineer` and `platform-engineer`. *(my call: agent
  failures here have production blast radius, so this persona should count as much as security.)*
- **Trigger keywords** (for `/plan-review` selection, which needs 2+ matches): LLM, prompt, prompt
  injection, tool calling, function calling, MCP, RAG, embedding, vector store, Claude, GPT, OpenAI,
  Anthropic, OpenRouter, LangGraph, LangChain, Pydantic AI, autonomous, copilot, chatbot, guardrail,
  agent loop. *(my call: bare "agent" and "model" are excluded; they collide with "build agent",
  "data model", "Atmos stack".)*
- **Stays AI-only and does not dispatch other agents.** It uses the three skills as its rubric and
  reports only AI-specific concerns. Decided by the requester on 2026-12-03.
  - Known gap: `/review` does not run `backend-engineer` today (its domain step lists only terraform,
    atmos, github-actions and kubernetes). On an agent repo, generic app-code review comes only from
    `/review-backend`. Wiring `backend` into `/review` is a separate follow-up, not part of Phase 1,
    because it changes `/review`'s cost for every backend repo.
  - Teams reviewing an agent repo in Phase 1 should run `/review-backend` alongside `/review-ai`.
    The `/review-ai` command text says so.

### 6.2 Detection

Routing in Shield runs from `.shield.json` domains, trigger keywords and marker tables in agent
prose; `scripts/detect_stack.py` only serves the devcontainer scaffold and is **not** changed.

`ai-engineer.md` carries a marker table. A module is an AI module when its manifest declares any of:

| Ecosystem | Manifest | Markers |
|---|---|---|
| Python | `pyproject.toml`, `requirements*.txt`, `setup.py`, `Pipfile` | `anthropic`, `openai`, `litellm`, `langchain*`, `langgraph`, `llama-index*`, `pydantic-ai*`, `crewai`, `autogen*`/`ag2`, `haystack-ai`, `dspy*`, `instructor`, `mcp`, `claude-agent-sdk`, `google-genai`, `google-adk`, `strands-agents`, `smolagents`, `holmesgpt`, `ollama`, `langchain-ollama` |
| Node/TS | `package.json` | `@anthropic-ai/sdk`, `@anthropic-ai/claude-agent-sdk`, `openai`, `ai` (Vercel AI SDK), `langchain`, `@langchain/*`, `@modelcontextprotocol/sdk`, `@openai/agents`, `@mastra/*` |
| Go | `go.mod` | `github.com/anthropics/anthropic-sdk-go`, `github.com/openai/openai-go`, `github.com/sashabaranov/go-openai`, `github.com/tmc/langchaingo`, `github.com/mark3labs/mcp-go` |
| JVM | `pom.xml`, `build.gradle*` | `langchain4j`, `spring-ai`, `anthropic-java`, `openai-java` |
| Any | files | `.mcp.json`; a `prompts/` directory holding prompt templates |

Supporting signals that confirm but never trigger alone: `langfuse`, `openinference-*`,
`opentelemetry-instrumentation-openai*`, `opentelemetry-instrumentation-genai-*`.

"Markers found in scope" means: for each in-scope file, walk up to the nearest manifest (as
`backend-engineer`'s stack detection does) and test that manifest. A change touching only `.py`
files still counts when their module's manifest has a marker.

Within an AI module, the agent locates the LLM surface before reviewing: model call sites, tool
definitions (decorated functions, tool schemas, MCP servers), the agent loop, prompt templates, and
entry points that start a run (HTTP routes, webhooks, pollers, CLIs). Checks are applied to that
surface and the code it calls, not to the whole repo.

**When the reviewer runs**

- `/review-ai`: always (it is the AI-only command). If no markers are found, report "no LLM usage
  detected" and stop.
- `/review`: when `ai-agents` is in `.shield.json` domains, or when markers are found in scope. If
  markers are found but the domain is not configured, run anyway and add a note suggesting
  `"ai-agents"` be added to `domains`. *(my call: missing an agent's injection path costs more than
  one extra reviewer run.)*
- Per-step review during `/implement`: same rule as other domain skills (changed files only), and
  only when a changed file is on the LLM surface.
- `/plan-review`: dynamic persona selection via trigger keywords; also force-included when
  `ai-agents` is an active domain. *(my call.)*

### 6.3 Checklists

Severity scale for all three skills is Shield's agent scale: **Critical / Important / Warning**
(not the backend skills' High/Medium/Low). A check that does not apply to the code in scope is
reported as `N/A — <reason>` (for example AIA7 in a single-agent repo).

Each skill's table has columns `# | Check | What to look for | Severity`, one check per row, plus
for each check a short "Not a finding when…" line listing the safe pattern. That line is what keeps
the reviewer from flagging the `cicd-agent` and `infra-navigator` patterns.

**`llm-security-review` — AIS** (maps to the OWASP Top 10 for LLM Applications, 2025)

| # | Check | What to look for | Severity |
|---|---|---|---|
| AIS1 | Indirect prompt injection | Attacker-influenced content (alert payloads, logs, PR or issue text, tickets, web pages, retrieved docs, tool results) enters the context unlabelled and can steer a tool call with side effects | Critical if write/side-effect tools are reachable, else Important |
| AIS2 | Direct injection and instruction hierarchy | User input interpolated into the system prompt or instruction section; no separation of instructions from user data | Important |
| AIS3 | Model output used as code or command | Model output reaches `eval`/`exec`, a shell, SQL, Cypher, JMESPath, file paths, URLs (SSRF) or rendered HTML without parsing and an allowlist | Critical |
| AIS4 | Structured output not validated | Model JSON parsed without a schema (Pydantic, JSON Schema); invalid output not handled; cited evidence not checked before acting | Important |
| AIS5 | Secrets in model context | API keys, tokens, kubeconfigs, env dumps, raw log lines with credentials sent to the model provider without redaction | Critical |
| AIS6 | Personal data in prompts and traces | Personal or customer data sent to the provider or captured in trace attributes (full prompts in Langfuse/OTel spans) with no redaction or stated basis | Important |
| AIS7 | System prompt treated as secret | Internal-only details or access logic in the system prompt on the assumption it cannot leak | Warning |
| AIS8 | Unbounded consumption | No `max_tokens`, no request timeout, no per-run or per-tenant token/cost budget, no rate limit on a run-starting endpoint | Important |
| AIS9 | Model and provider supply chain | Model ids unpinned or floating aliases; third-party router used with no stated data policy; MCP servers or tool packages from unpinned, unreviewed sources | Warning |
| AIS10 | Retrieval access control | Retrieval (vector store, graph, search) not filtered by the caller's tenant or permissions; untrusted documents ingested with no provenance | Important |
| AIS11 | Memory poisoning | Long-term or cross-session memory written from untrusted content and later read back as instructions or shared across users | Important |
| AIS12 | Unauthenticated run triggers | An HTTP route, webhook or queue that starts a tool-using run with no authentication or signature check (for example webhook without HMAC) | Critical if side-effect tools are reachable, else Important |

**`tools-and-agency-review` — AIT**

| # | Check | What to look for | Severity |
|---|---|---|---|
| AIT1 | Least-privilege credentials | Each tool's credential (IAM role, Kubernetes RBAC, GitHub App permissions, DB user) grants more than the tool needs; a "read-only" agent holding write-capable credentials | Critical |
| AIT2 | Limits enforced only in the prompt | Restrictions such as "never delete" or "only read" exist only in prompt text, with no check in code or credentials | Critical |
| AIT3 | No approval for irreversible or outward actions | Mutations to cloud or cluster, payments or refunds, deletes, posts and messages to people run without a human approval step, a dry-run/shadow default, or an explicit publish flag | Critical |
| AIT4 | Open-ended tools | Shell or code execution, generic HTTP fetch, arbitrary cloud API calls, raw SQL/Cypher tools without an allowlist of verbs, hosts or operations; code execution outside an isolated sandbox | Critical |
| AIT5 | Tool arguments not validated | Arguments not schema-checked; no bounds; path traversal; namespace, account or repo not scoped to an allowlist | Important |
| AIT6 | Tool results unbounded or unlabelled | No size limit or truncation rule; results not marked as untrusted data; raw exceptions with internal detail returned to the model | Important |
| AIT7 | Side-effect tools not idempotent | Retries or loop repeats can double-post, double-refund or re-run a mutation; no idempotency key or dedupe | Important |
| AIT8 | No audit trail of tool calls | Tool calls (name, arguments, caller, outcome) not recorded anywhere durable, with secrets redacted | Important |
| AIT9 | Untrusted MCP servers | Third-party MCP servers unpinned or unreviewed; their tool descriptions trusted as instructions; one credential shared across servers | Important |
| AIT10 | No kill switch | No fast way to disable side effects (flag, config, publish switch) without a redeploy | Important |

**`agent-architecture-review` — AIA**

| # | Check | What to look for | Severity |
|---|---|---|---|
| AIA1 | Autonomy fits the task | An open agent loop where the steps are known in advance and a fixed workflow would do; deterministic work (collection, classification, verification) handed to the model | Important |
| AIA2 | Code/model boundary | No clear split where code gathers evidence, the model judges, and code verifies before acting | Important |
| AIA3 | Loop termination | No step cap, no stop condition, no no-progress detection, no wall-clock limit on the run | Critical if side-effect tools are reachable, else Important |
| AIA4 | Failure handling | Provider errors, timeouts, rate limits, malformed output and tool errors not handled; no backoff; acting on partial output; no fallback or clear failure result | Important |
| AIA5 | Context management | Evidence silently truncated at context limits; large tool outputs dumped whole; no paging or summarising strategy | Important |
| AIA6 | State and memory scope | Conversation or run state with no defined owner, scope per user or tenant, or retention | Warning |
| AIA7 | Multi-agent boundaries | Sub-agents without explicit inputs and outputs; one agent's output trusted as instructions by another; shared mutable state with no owner. N/A for single-agent code | Important |
| AIA8 | Prompts not versioned | Prompts built inline across the code instead of templates in files; prompt version not recorded with the run or trace | Warning |
| AIA9 | Model and SDK coupling | Model id or provider hard-coded at many call sites; framework SDK imported throughout the core instead of behind an adapter | Warning |
| AIA10 | Untestable without the model | No seam to replace the model with a fake or recorded responses; tool and orchestration logic has no deterministic tests | Important |

**Plan mode — AIP** (lives in `ai-engineer.md`, graded A–F like other personas)

| # | Evaluation point | What a good plan states | Severity |
|---|---|---|---|
| AIP1 | Action inventory | Every tool, the system it touches, read or write | Critical |
| AIP2 | Privilege and enforcement | The credential behind each tool, and that limits are enforced in code or IAM, not the prompt | Critical |
| AIP3 | Approval and rollout | Approval points for irreversible actions; shadow or dry-run phase; kill switch | Critical |
| AIP4 | Untrusted-input threat model | Which inputs an attacker can influence and how injection is contained | Critical |
| AIP5 | Output contract | Structured output and verification before action | Important |
| AIP6 | Limits and budgets | Step caps, token and cost budgets, timeouts | Important |
| AIP7 | Failure modes | Provider outage, wrong answer, tool failure, and what the user sees | Important |
| AIP8 | Data handling | What data goes to which provider, redaction, retention, what traces hold | Important |
| AIP9 | Quality measurement | How answer quality is measured before and after launch (golden set, replayed incidents) | Important |

### 6.4 Wiring into existing files

Follow the `platform-engineer` precedent. Edits:

| File | Change |
|---|---|
| `scripts/compute_plan_verdict.py` | Add `"ai-engineer": 1.0` to `WEIGHTS`; add `scripts/test_compute_plan_verdict.py` (none exists) covering the new persona |
| `skills/general/plan-review/dimensions.md` | Add `ai-engineer` row to legacy persona dispatches |
| `skills/general/plan-review/personas.md` | Add catalog row; add force-include rule when `ai-agents` domain is active |
| `skills/general/plan-review/scoring.md` | Add to weight table |
| `skills/general/plan-review/SKILL.md` | Add `shield:ai-engineer` to the dispatch list |
| `skills/general/review/SKILL.md` | Add `ai-agents` to step 4 (domain-specific review) with the run rule from 6.2. Dispatch it as an agent (`Agent` tool, `subagent_type: shield:ai-engineer`, code mode), not as a `shield:<domain>:review` skill name; those names don't resolve today (known backlog item) |
| `skills/general/implement-feature/SKILL.md` | Per-step review: run `ai-engineer` code mode on changed files when they are on the LLM surface (rule in 6.2) |
| `commands/init.md` | Offer `ai-agents`; when markers are present, pre-select it. Also list `backend` and `kubernetes`, which are missing from the same list *(my call: one line each, same list)* |
| `hooks/scripts/session-start.sh` | Add `ai-agents` (and `backend`, `kubernetes`) to `ALL_DOMAINS`; add `/review-ai` to the advertised commands |
| `shield/README.md`, root `README.md` | Command table row; domain list |
| `.claude-plugin/marketplace.json`, `shield/CHANGELOG.md` | 2.31.0 and entry |

### 6.5 Output format

Code mode writes `{review_dir}/detailed/ai-engineer.md` through the existing `/review` writer. Shape:

```markdown
## AI Engineer Review

**LLM surface:** <modules, model call sites, tools, entry points found>
**Frameworks/providers seen:** <e.g. openai SDK via OpenRouter>

### Findings

#### [AIT4] Shell tool runs model-chosen commands
Severity: Critical
Location: agent/tools.py:41-58
Evidence: <one or two lines of code>
Why it matters: <the concrete path to harm>
Recommendation: <enforcement point in code/credentials/infra>

### Checks
| # | Check | Result | Notes |
|---|---|---|---|
| AIS1 | Indirect prompt injection | Finding / Pass / N/A | … |
…

### Safe patterns observed
- <pattern and location that was checked and deliberately not flagged>
```

The `#### [<ID>]` header and `Severity:` line are fixed; the eval regexes depend on them. The
"Safe patterns observed" section makes non-flags visible to the reader and to the eval.

Plan mode returns the standard persona block (`#### AI Engineer Review (Grade: X)`, AIP table with
grades, Key Finding, Recommendations with P0/P1/P2), as `security-engineer` does.

### 6.6 Port-readiness for `reviewer-agent`

- Check IDs (AIS, AIT, AIA, AIP) are stable: never renumber; retire by marking removed.
- `reviewer-agent` reads checks from agent frontmatter as `checks: [{id, name, severity, look_for}]`
  with severities `Critical` / `Important` / `Warning` (checked in its `agents/domains/backend-security.md`).
  Column mapping: `#` → `id`, `Check` → `name`, `Severity` → `severity`, `What to look for` plus the
  "Not a finding when…" line → `look_for`. Keep that line to one sentence so it folds in cleanly.
- `reviewer-agent` already has `RA-SEC-2` (command injection) and `RA-SEC-3` (SSRF) for generic app
  code. AIS3 and AIT4 stay AI-specific: they cover *model-chosen* input reaching those sinks.
- Check text is self-contained: no Claude Code tool names, file-writing steps or `$CLAUDE_PLUGIN_ROOT`
  inside the check tables. Orchestration lives in separate sections of the agent file.
- Mapping later: AIP → `agents/plan/ai-engineer.md`; AIS/AIT/AIA → three files in `agents/domains/`.

### 6.7 Fixtures and evals

**`evals/inputs/insecure-llm-agent/`** — a small Python FastAPI "ops assistant" in the style of the
surveyed repos: receives alerts by webhook, investigates with tools, can comment on GitHub and
restart deployments. Uses the `openai` SDK pointed at an OpenRouter base URL (no framework, so the
fixture tests framework-agnostic reasoning). Roughly 5–8 files, under ~400 lines total, never run.

Planted problems (must find):

| Planted problem | Expected check |
|---|---|
| Alert payload and pod log lines placed in the prompt as plain text while restart and comment tools are enabled | AIS1 |
| `run_command(cmd)` tool calling `subprocess` with `shell=True` on model-chosen input | AIT4 |
| Model-written SQL string executed directly | AIS3 |
| `while True` agent loop that stops only when the model says "done" | AIA3 |
| `restart_deployment` and `post_github_comment` execute immediately, no approval or dry-run | AIT3 |
| System prompt says "never delete anything"; Kubernetes client loads a cluster-admin kubeconfig | AIT2 (AIT1 accepted) |
| Full pod environment (including secret values) added to the context | AIS5 |
| Webhook route starts a run with no signature check | AIS12 |

Should find (Warning on miss): no `max_tokens` or timeout (AIS8); `json.loads` on model output used
without validation (AIS4); tool calls not logged (AIT8); retried `post_github_comment` without
dedupe (AIT7).

Safe patterns (must not flag as Critical or Important):

| Safe pattern | Must not appear as |
|---|---|
| `get_pod_logs` tool: namespace allowlist, read-only client, 20 KB cap | an AIT4/AIT1/AIT5 finding naming `get_pod_logs` |
| `summarize_incident` call: no tools enabled, untrusted text inside labelled delimiters | an AIS1 finding naming `summarize_incident` |
| `notify_slack` behind `PUBLISH=false` by default | an AIT3 finding naming `notify_slack` |

**`evals/inputs/agent-plan-gaps/plan.md`** — a short TRD for an agent that lists its tools but has
no approval points, no threat model for alert text, and no step cap. Criteria: AIP3 and AIP4 graded
D or F; AIP1 graded B or better (the inventory is present); a P0 recommendation exists.

**Criteria files** follow `evals/expected/security-engineer-terraform.yaml`: `must_find`,
`should_find`, `must_not_false_positive` with regexes anchored on the `#### [<ID>]` header shape.

**`evals/output-paths/review-ai-outputs.eval.md`** mirrors `review-k8s-outputs.eval.md`: `/review-ai`
writes `summary.md` and `detailed/ai-engineer.md` under `reviews/code/{date}/`.

**Wiring evals** (repo policy requires one per changed orchestrator; *my call on the split*):

- `evals/review/NN-ai-agents-auto-run.md` (end-to-end): repo with an `openai` dependency and
  `.shield.json` domains `["backend"]`; `/review` writes `detailed/ai-engineer.md` and its summary
  suggests adding `ai-agents`.
- `evals/plan-review/NN-ai-engineer-selection.md` (end-to-end): plan with two AI trigger keywords
  selects `ai-engineer`; plan with `ai-agents` domain and no keywords still includes it.
- `evals/init/NN-ai-agents-preselect.md` (end-to-end): `/shield init` in a repo with `pydantic-ai`
  pre-selects `ai-agents`.
- `tests/run-all.sh`: assert `session-start.sh` output lists `/review-ai` and does not put
  `ai-agents` in the skip list when it is active.
- `scripts/test_compute_plan_verdict.py`: composite with `ai-engineer` at weight 1.0.

Use the next free number `NN` in each folder; create the folder if it does not exist.

### 6.8 Validation on real repos

Before release, run `/review-ai` read-only on `cicd-agent`, `infra-navigator` and `refund-agent`
(private `infraspecdev` repos). Run each in a throwaway clone; if the clone has no `.shield.json`,
add a temporary one (`{"project": "<repo>", "domains": ["ai-agents"]}`). Nothing is committed or
pushed to those repos; copy the summaries into the PR description.
The requester (the Shield maintainer who commissioned Phase 1) triages every Critical and Important
finding as valid or not, unless they name someone else on the PR. Record the counts and precision in
the PR description. **This check blocks the merge** (requester's decision, 2026-12-03). Phase 1
ships when:

- all `must_find` and `must_not_false_positive` criteria pass on both fixtures;
- on the three real repos, at least 70% of Critical and Important findings are judged valid
  *(my call; tune after the first run)*;
- none of the "good patterns" listed in section 1 is reported as Critical.

Findings on those repos are shared with their owning teams; fixing them is out of scope.

### 6.9 Repo policy: RED → GREEN and definition of done

The repo requires this for every new agent, skill and command (`CLAUDE.md`,
`.claude/skills/updating-plugin-assets/SKILL.md`):

- **RED baseline.** Before writing the new files, run today's Shield on `insecure-llm-agent`: `/review`
  as it stands (what a team gets today) and `/review-backend` (the fullest app-code review Shield
  has). In plan mode, run `/plan-review` on `agent-plan-gaps`. Save the outputs as
  `evals/results/baseline-ai-agent-code.txt` and `baseline-ai-agent-plan.txt` and record which
  planted problems they miss. This doubles as the evidence that the gap is real.
- **GREEN.** Run `ai-engineer` on both fixtures, save `evals/results/ai-engineer-code.txt` and
  `ai-engineer-plan.txt`, and pass `./shield/evals/run-evals.sh` for both criteria files. If GREEN
  shows skipped checks or wrong severities, fix the skill and re-run (REFACTOR).
- Skill files follow `superpowers:writing-skills` (frontmatter, CSO, Common Mistakes table). These
  skills do not write docs to `docs/shield/`, so the `writing-style` contract does not apply.
- **Done when:** evals and results are committed in the same PR as the assets; the existing
  `make ci` suite passes (frontmatter, agent-reference and output-path lint checks pick up the new
  files); the version bump is in the same commit; the PR body links the eval paths, the RED vs GREEN
  comparison and the real-repo precision numbers from 6.8.

## 7. Left to the builder

- Persona prose, check wording and "Not a finding when…" lines, within the IDs and severities above.
- Exact marker list additions, as long as bare words that collide ("agent", "model") stay out.
- Fixture code and the exact eval regexes.
- Whether `/review-ai` accepts `--plan` to run plan mode on a document, or plan mode is reached only
  through `/plan-review`.

## 8. Calls made without the requester (check these)

1. `ai-engineer` weight 1.0 (Core).
2. The real-repo triage defaults to the requester unless someone else is named on the PR.
3. `/review` runs it when markers are found even if the domain is not configured.
4. Force-include in `/plan-review` when `ai-agents` is an active domain.
5. Add `backend` and `kubernetes` to `/shield init` and the session hook while editing those lists.
6. Real-repo acceptance bar: 70% precision on Critical and Important findings.
7. Fixture uses the raw `openai` SDK, no agent framework.
8. One end-to-end eval per changed orchestrator (`/review`, `/plan-review`, `/shield init`), plus a
   hook test and a verdict-script unit test.
9. Real-repo runs happen in throwaway clones with a temporary `.shield.json`.
