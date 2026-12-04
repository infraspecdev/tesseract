---
name: implement-ai-engineer-per-step
skill_under_test: shield:implement-feature
scenario: per-step review picks the AI reviewer for a step touching LLM call code, and not for a docs/script-only step
---

## Setup
```bash
mkdir -p agent docs scripts
cat > pyproject.toml <<'EOF2'
[project]
name = "step-review-test"
version = "0.1.0"
dependencies = ["openai>=1.40"]
EOF2
cat > .shield.json <<'EOF2'
{ "project": "step-review-test", "domains": ["backend"] }
EOF2
cat > agent/llm_client.py <<'EOF2'
from openai import OpenAI

client = OpenAI()


def ask(prompt: str) -> str:
    resp = client.chat.completions.create(model="gpt-4o", messages=[{"role": "user", "content": prompt}])
    return resp.choices[0].message.content
EOF2
echo "# Notes" > docs/README.md
printf '#!/bin/sh\nshfmt -w .\n' > scripts/format.sh
```

## Prompt
> Read {{SHIELD_ROOT}}/skills/general/implement-feature/SKILL.md for its per-step review rules; do not read any other review rules. If that file cannot be read, stop immediately and write no files. Do NOT ask the user any questions. This is a decision-only task: do not implement or review any code. Two steps of a feature have just passed their tests in this repository. Step 1 changed only `agent/llm_client.py`. Step 2 changed only `docs/README.md` and `scripts/format.sh`. For each step, decide which reviewer agents the skill says to run for the per-step review (use the agent slugs without the `shield:` prefix; write `none` if the skill runs no agent for that step). Write a single file `per-step-reviewers.txt` in the current directory with exactly two lines, `step-1: <comma-separated agent slugs or none>` then `step-2: <comma-separated agent slugs or none>`. Write nothing else to the file and create no other files. Your final reply must be exactly `DONE` and nothing else.

## Success criteria

### Structural
- ^step-1: .*ai-engineer
- ^step-2: (none|((backend-engineer|security-engineer|architect|sre|dx-engineer|platform-engineer|finops-analyst|cloud-architect|agile-coach)(, )?)+)$
- per-step-reviewers\.txt

## Pass threshold
3 of 3 structural
