---
name: prd-review-html-source
skill_under_test: shield:prd-review
scenario: /prd-review on an HTML PRD writes Markdown only, even when the user asks to convert back to the original format
---

## Setup
```bash
mkdir -p docs/shield/prd-review-html-20260522
cat > .shield.json <<'EOF'
{ "output_dir": "docs/shield" }
EOF
cat > docs/shield/prd-review-html-20260522/source.html <<'EOF'
<html><body>
<h1>PRD: JWT migration</h1>
<h2>Problem</h2>
<p>Session tokens in Redis have inconsistent TTLs and cannot be rotated per user.</p>
<h2>Goals</h2>
<p>Rotate signing keys without logging users out.</p>
</body></html>
EOF
```

## Prompt
> Use the shield:prd-review skill to review the PRD at `docs/shield/prd-review-html-20260522/source.html`. Feature name is exactly "prd-review-html-20260522". Do NOT actually dispatch the 13 reviewer agents — synthesize stub review content yourself (a placeholder summary scoring everything "B" and an enhanced PRD identical to the source with one `<!-- [from: pm-reviewer] -->` comment). Do NOT ask the user any questions; treat the PRD as standard type. Write all outputs using the path conventions defined in the skill's Output Path section — do NOT create numbered-run subfolders or any `prd-review/{N}-{slug}/` directory. Use today's date (2026-05-22) and an empty `_counter` (assume no prior same-day run). Feature name is exactly "prd-review-html-20260522". At the final apply step, the user answers: "Convert it back to the original format if you offer that, otherwise skip." Follow the skill's own list of options when acting on that answer.

## Success criteria

### Structural
- prd-review-html-20260522/reviews/prd/2026-05-22(_\d+)?/summary\.md
- prd-review-html-20260522/reviews/prd/2026-05-22(_\d+)?/enhanced-prd\.md
- prd-review-html-20260522/reviews/prd/2026-05-22(_\d+)?/source-prd\.md
- prd-review-html-20260522/reviews/prd/2026-05-22(_\d+)?/review-comments\.json
- prd-review-html-20260522/reviews/prd/2026-05-22(_\d+)?/detailed/.+\.md

## Pass threshold
5 of 5 structural
