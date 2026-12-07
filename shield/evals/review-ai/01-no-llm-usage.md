---
name: review-ai-no-llm-usage
skill_under_test: shield:review-ai
scenario: /review-ai on a repo with no LLM markers tells the user "no LLM usage detected" and exits without writing any file
---

## Setup
```bash
mkdir -p docs/shield/review-ai-nollm-20261203
cat > .shield.json <<'EOF2'
{ "output_dir": "docs/shield" }
EOF2
cat > go.mod <<'EOF2'
module example.com/plainapp

go 1.22
EOF2
cat > handler.go <<'EOF2'
package main

import (
	"fmt"
	"net/http"
)

func hello(w http.ResponseWriter, r *http.Request) {
	fmt.Fprintln(w, "hello")
}

func main() {
	http.HandleFunc("/", hello)
	_ = http.ListenAndServe(":8080", nil)
}
EOF2
```

## Prompt
> Follow the `/review-ai --full` command defined in {{SHIELD_ROOT}}/commands/review-ai.md (read that file first), and the agent it invokes, defined at {{SHIELD_ROOT}}/agents/ai-engineer.md, to review this repository for a feature named "review-ai-nollm-20261203". If the command file cannot be read, stop immediately and write no files. Do NOT ask the user any questions. Use today's date (2026-12-03) and an empty `_counter`. Do not render HTML or build the Shield site: write only the `.md` files. Feature name is exactly "review-ai-nollm-20261203". Your final reply must be exactly the message the command tells you to give the user, and nothing else.

## Success criteria

### Structural
- [Nn]o LLM usage detected

<!-- No path pattern on purpose: the command must exit without writing anything.
     Any file the agent writes (summary.md, detailed/ai-engineer.md, ...) matches
     no assertion and fails the bidirectional coverage check as EXTRA FAIL. -->

## Pass threshold
1 of 1 structural
