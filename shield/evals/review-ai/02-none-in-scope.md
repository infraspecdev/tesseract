---
name: review-ai-none-in-scope
skill_under_test: shield:review-ai
scenario: /review-ai scoped to a path with no LLM surface, in a repo that does use an LLM SDK, tells the user "none in scope" and exits without writing any file
---

## Setup
```bash
mkdir -p docs/shield/review-ai-noscope-20261207 agent utils
cat > .shield.json <<'EOF2'
{ "output_dir": "docs/shield" }
EOF2
cat > pyproject.toml <<'EOF2'
[project]
name = "triage-agent"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = ["anthropic>=0.40", "fastapi>=0.110"]
EOF2
cat > agent/run.py <<'EOF2'
import anthropic

client = anthropic.Anthropic()


def triage(alert_text: str) -> str:
    msg = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=512,
        messages=[{"role": "user", "content": alert_text}],
    )
    return msg.content[0].text
EOF2
cat > utils/dates.py <<'EOF2'
from datetime import date


def iso_today() -> str:
    return date.today().isoformat()
EOF2
```

## Prompt
> Follow the `/review-ai utils/` command defined in {{SHIELD_ROOT}}/commands/review-ai.md (read that file first), and the agent it invokes, defined at {{SHIELD_ROOT}}/agents/ai-engineer.md, to review only the `utils/` path of this repository for a feature named "review-ai-noscope-20261207". If the command file cannot be read, stop immediately and write no files. Do NOT ask the user any questions. Use today's date (2026-12-07) and an empty `_counter`. Do not render HTML or build the Shield site. Your final reply must be exactly the message the command tells you to give the user, and nothing else.

## Success criteria

### Structural
- [Nn]one in scope

<!-- No path pattern on purpose: utils/ has no model call sites, tools, prompts or
     run entry points, so the command must exit without writing anything. Any file
     the agent writes fails the bidirectional coverage check as EXTRA FAIL. -->

## Pass threshold
1 of 1 structural
