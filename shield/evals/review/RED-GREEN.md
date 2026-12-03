# review — RED→GREEN paper trail

**Change:** `/review` step 4 (domain-specific review) now dispatches the
`shield:backend-engineer` agent when `backend` is in `.shield.json` domains or a
backend marker owns an in-scope file. Step 6 owns the backend specialists
(`security-engineer`, `architect`, `sre`) and `backend-engineer` is told to skip its
own Specialist Dispatch, so none runs twice. Infra-only agents (`finops-analyst`,
`cloud-architect`, `platform-engineer`) are skipped when no infra files are in scope.

Why the orchestrator owns specialist dispatch: Claude Code subagents cannot spawn
subagents, so `backend-engineer` dispatched via the Agent tool cannot reliably run
its specialists itself. Dispatching them from `/review` is deterministic either way.

Both runs: `EVAL_PLUGIN_DIR=$PWD/shield EVAL_TIMEOUT=1200 ./shield/evals/run-eval.sh review/01-python-service-runs-backend`
(working-copy plugin, real `/review`, live subagent dispatch). Fixture: FastAPI
`orders-api` with `pyproject.toml`, no `domains` in `.shield.json`.

## RED (old skill — no `backend` entry in step 4)

Six agents dispatched via step 6 auto-select: `backend-engineer`, `security-engineer`,
`sre`, `architect`, `finops-analyst`, `cloud-architect`.

- `backend-engineer` ran only because auto-select happened to pick it. Nothing in the
  skill requires it, so it depends on the model's choice.
- `finops-analyst` and `cloud-architect` ran against a 23-line Python app with no
  infra code. The orchestrator itself noted that cost, sustainability and most pillars
  "could not be assessed".
- No instruction stops `backend-engineer` from also dispatching
  `security-engineer`/`architect`/`sre`, so those specialists could run twice.

Against the committed eval (allowlisted `detailed/` files), the RED file set fails
the coverage check: `detailed/finops-analyst.md` and `detailed/cloud-architect.md`
are EXTRA FAIL. (The first draft of the eval used a generic `detailed/*.md` pattern
and passed on RED; it was tightened to the allowlist so it discriminates.)

## GREEN (new skill)

```
=== 01-python-service-runs-backend ===
  STRUCTURAL: 3/3
  COVERAGE:   5/5 agent files match a structural pattern
  THRESHOLD: 3 of 3 structural
  RESULT: PASS 01-python-service-runs-backend
```

- Four agents dispatched: `backend-engineer`, `security-engineer`, `architect`, `sre`.
- The orchestrator reported backend ran "on the `pyproject.toml` marker" (no domains set).
- It skipped `agile-coach` (no story context) and `finops-analyst`/`cloud-architect`/
  `platform-engineer` (no infra files in scope).
- `detailed/backend-engineer.md` header: "**Specialists consulted:** dispatched by
  /review (skipped here as instructed)". Each specialist ran once.
- Cost: 4 agents, down from 6 in RED.
