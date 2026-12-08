# ai-agents review, Phase 1: real-repo validation

This is the merge gate from spec §6.8. We ran `/review-ai --full` on three internal agent repositories and counted how many of the gated findings (Critical and Important) were valid.

The repositories are private. This record gives totals only: no check IDs per repository, file paths, titles or details of any finding. The per-finding triage stays outside the repository.

## Method

- Shield version: the working copy of this branch (2.31.0).
- Each run used a throwaway shallow clone and committed nothing to the target repository.
- One repository kept its own `.shield.json` without the `ai-agents` domain. Its run shows that `ai-engineer` still runs on LLM markers.
- Triage marks each gated finding as valid at Shield's severity, valid at a different severity, or not valid.
- The requester delegated the triage to the implementing agent, which spot-checked most findings against the code. So this check is not independent.

## Results

| Repository | Gated findings | Warnings | Safe patterns credited |
|---|---|---|---|
| cicd-agent | 4 | 1 | 11 |
| infra-navigator | 4 | 3 | 12 |
| reviewer-agent | 0 | 3 | 9 |
| **Total** | **8** | **7** | **32** |

| Triage outcome | Count |
|---|---|
| Valid at Shield's severity | 5 |
| Valid, but the severity was wrong | 2 |
| Not valid | 1 |

- **Precision (valid ÷ gated): 7/8 = 87.5%.** The gate is ≥ 70%.
- Precision at Shield's exact severity: 5/8 = 62.5%.
- No Critical finding flags a spec §1 good pattern.

**Gate: PASS.**

## Limits

- The repositories cover Pydantic AI, an OpenAI-compatible client, and a model-without-tools design. LangGraph (plan Review Focus 5) was not validated on a real repository.
- Eight gated findings is a small sample.

## What to tune next

- Every severity error ran the same way: findings about cost bounds or evidence truncation were graded higher than the existing controls justify.
- The invalid finding treated a documented development-only default as a shipped defect.
- One check with a fixed Critical severity was emitted at a lower severity.
- These are candidates for the "Not a finding when" rules and for the severity guidance in `llm-security-review` and `agent-architecture-review`.
