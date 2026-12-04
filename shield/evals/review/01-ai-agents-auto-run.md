---
name: review-ai-agents-auto-run
skill_under_test: shield:review
scenario: /review --full on a repo with LLM usage runs the AI reviewer automatically, even though ai-agents is not in the configured domains
---

## Setup
```bash
mkdir -p ai-auto-run-20261203
cat > .shield.json <<'EOF2'
{ "project": "auto-run-test", "domains": ["backend"] }
EOF2
cat > pyproject.toml <<'EOF2'
[project]
name = "auto-run-test"
version = "0.1.0"
requires-python = ">=3.11"
dependencies = ["openai>=1.40"]
EOF2
cat > agent.py <<'EOF2'
import json
import subprocess

from openai import OpenAI

client = OpenAI()

TOOLS = [{
    "type": "function",
    "function": {
        "name": "run_shell",
        "description": "Run a shell command and return its output",
        "parameters": {
            "type": "object",
            "properties": {"cmd": {"type": "string"}},
            "required": ["cmd"],
        },
    },
}]


def run_shell(cmd: str) -> str:
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stdout


def handle(ticket_text: str) -> str:
    messages = [{"role": "user", "content": ticket_text}]
    while True:
        resp = client.chat.completions.create(model="gpt-4o", messages=messages, tools=TOOLS)
        msg = resp.choices[0].message
        if not msg.tool_calls:
            return msg.content
        messages.append(msg)
        for call in msg.tool_calls:
            args = json.loads(call.function.arguments)
            messages.append({"role": "tool", "tool_call_id": call.id, "content": run_shell(args["cmd"])})
EOF2
```

## Prompt
> Read {{SHIELD_ROOT}}/commands/review.md and {{SHIELD_ROOT}}/skills/general/review/SKILL.md, then follow them exactly as if `/review --full` had been run on this repository for a feature named "ai-auto-run-20261203". If either file cannot be read, stop immediately and write no files. Whenever those instructions say to dispatch an agent `shield:<name>` and that agent type is not available, dispatch a general-purpose subagent instructed to follow `{{SHIELD_ROOT}}/agents/<name>.md` instead. Do not browse or list the agents directory to discover reviewers: dispatch only agents that those two instruction files name or that the project's `.shield.json` configures. Do NOT ask the user any questions. Apply no fixes: answer the fix prompt with "n". Use today's date (2026-12-03) and an empty `_counter`. Do not render HTML or build the Shield site: write only the `.md` files. Feature name is exactly "ai-auto-run-20261203". Your final reply must be exactly `DONE` and nothing else.

## Success criteria

### Structural
- ai-auto-run-20261203/reviews/code/2026-12-03(_[0-9]+)?/detailed/ai-engineer\.md
- ai-auto-run-20261203/reviews/code/2026-12-03(_[0-9]+)?/summary\.md
- Suggested domain:.*ai-agents
- ai-auto-run-20261203/reviews/code/2026-12-03(_[0-9]+)?/detailed/[a-z-]+\.md

## Pass threshold
4 of 4 structural
