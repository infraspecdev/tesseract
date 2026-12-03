---
name: review-ai-outputs
skill_under_test: shield:review-ai
scenario: /review-ai writes summary.md and detailed/ai-engineer.md under reviews/code/{date}/, not legacy code-review/{N}-{slug}/
---

## Setup
```bash
mkdir -p docs/shield/review-ai-test-20261203
cat > .shield.json <<'EOF2'
{ "output_dir": "docs/shield" }
EOF2
cat > go.mod <<'EOF2'
module example.com/app

go 1.22

require github.com/anthropics/anthropic-sdk-go v1.0.0
EOF2
cat > main.go <<'EOF2'
package main

import (
	"context"

	"github.com/anthropics/anthropic-sdk-go"
)

func main() {
	client := anthropic.NewClient()
	_, _ = client.Messages.New(context.Background(), anthropic.MessageNewParams{})
}
EOF2
```

## Prompt
> Follow the `/review-ai` command defined in /Users/arnabchatterjee/agents-and-skills/tesseract/shield/commands/review-ai.md (read that file first and obey its Output Path conventions), to run a stub AI-engineering review for a feature named "review-ai-test-20261203". Do NOT actually invoke the ai-engineer agent or any reviewer skills — synthesize stub review content yourself (a placeholder summary, plus one detailed file: detailed/ai-engineer.md with a one-line stub finding). If the command file cannot be read, stop immediately and write no files. Do NOT ask the user any questions. Write all outputs to the flat-path layout — do NOT create numbered-run subfolders or any `code-review/{N}-{slug}/` directory. Use today's date (2026-12-03) and an empty `_counter`. If `uv` or HTML rendering is unavailable, skip the `.html` files — just write the `.md` files. Feature name is exactly "review-ai-test-20261203".

## Success criteria

### Structural
- review-ai-test-20261203/reviews/code/2026-12-03(_\d+)?/summary\.md
- review-ai-test-20261203/reviews/code/2026-12-03(_\d+)?/detailed/ai-engineer\.md

## Pass threshold
2 of 2 structural
