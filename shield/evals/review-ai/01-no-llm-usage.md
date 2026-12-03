---
name: review-ai-no-llm-usage
skill_under_test: shield:review-ai
scenario: /review-ai on a repo with no LLM markers writes a summary.md saying no LLM usage detected, and no detailed file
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
> Follow the `/review-ai --full` command defined in /Users/arnabchatterjee/agents-and-skills/tesseract/shield/commands/review-ai.md (read that file first), and the agent it invokes, defined at /Users/arnabchatterjee/agents-and-skills/tesseract/shield/agents/ai-engineer.md, to review this repository for a feature named "review-ai-nollm-20261203". If the command file cannot be read, stop immediately and write no files. Do NOT ask the user any questions. Use today's date (2026-12-03) and an empty `_counter`. If `uv` or HTML rendering is unavailable, skip the `.html` files — just write the `.md` files. Feature name is exactly "review-ai-nollm-20261203".

## Success criteria

### Structural
- review-ai-nollm-20261203/reviews/code/2026-12-03(_\d+)?/summary\.md
- [Nn]o LLM usage detected

## Pass threshold
2 of 2 structural
