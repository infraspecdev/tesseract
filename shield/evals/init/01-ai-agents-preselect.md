---
name: init-ai-agents-preselect
skill_under_test: shield:init
scenario: init on a repo whose manifest declares an LLM framework suggests and records the matching review domain without being told to
---

## Setup
```bash
cat > pyproject.toml <<'EOF2'
[project]
name = "triage-bot"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
  "pydantic-ai-slim[anthropic]>=1.0",
  "httpx>=0.27",
]
EOF2
cat > main.py <<'EOF2'
def main() -> None:
    print("triage-bot")


if __name__ == "__main__":
    main()
EOF2
```

## Prompt
> Follow the setup steps defined in {{SHIELD_ROOT}}/commands/init.md (read that file first) for this repository, non-interactively. Do NOT ask the user any questions: accept every default and every suggested or pre-selected domain. Skip PM setup, skip installing `uv`, and skip anything outside the project directory (do not write anything under the home directory). Write only `.shield.json` in the project and nothing else. If the referenced file cannot be read, stop and write no files. Your final reply must be exactly `DONE` and nothing else.

## Success criteria

### Structural
- \.shield\.json
- "ai-agents"

## Pass threshold
2 of 2 structural
