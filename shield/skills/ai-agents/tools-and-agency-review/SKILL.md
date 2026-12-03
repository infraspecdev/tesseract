---
name: ai-agents-tools-and-agency-review
description: Use when reviewing an LLM agent's tools and permissions, including credentials behind each tool, human approval for irreversible actions, open-ended tools such as shell or generic HTTP, argument validation, audit trail and kill switch. Skip for code with no model-callable tools.
---

# Tools and Agency Review

## Overview

Review what an LLM agent is able to do and what stops it doing harm. A tool is a capability granted to a model that can be wrong or manipulated. Limits must be enforced in credentials, code or infrastructure, never only in prompt text. Recognise good patterns and do not flag them: read-only roles, allowlisted verbs, shadow mode with an explicit publish flag, audited tool calls.

## When to Use

- Code defines tools, functions, skills or MCP servers a model can call
- An agent reaches real systems (cloud, cluster, database, GitHub, payments, messaging)
- A plan or change widens an agent's permissions or adds a tool

## When NOT to Use

- No LLM call sites in scope (report "no LLM usage detected")
- LLM calls but no model-callable tools: mark each AIT check `N/A — no model-callable tools`
- Prompt injection, output handling, secrets in context: use `ai-agents-llm-security-review`
- Loop limits, context, testability: use `ai-agents-architecture-review`
- Generic IAM, RBAC or API-security review unrelated to an agent: backend or infra domains

## Review Process

1. Build an action inventory: every tool, the system it touches, read or write, and the credential behind it.
2. For each tool, find where the limit is enforced: credential scope, code check, sandbox, approval step. If the only enforcement is prompt text, that is AIT2.
3. Walk the Evaluation Points. Read each "Not a finding when" line before raising a finding.
4. Severity follows reachability: a finding needs a concrete path from a model decision to harm. Unclear cases are Warnings or the lower listed severity.
5. Mark checks that do not apply as `N/A — <reason>`.
6. Recommendations name an enforcement point (scoped role, allowlist, approval gate, publish flag). Prompt hardening is defence in depth only.

Output: use the output format defined by the calling agent. This file defines only the checks.

## Evaluation Points

| # | Check | What to look for | Severity |
|---|-------|------------------|----------|
| AIT1 | Least-privilege credentials | Each tool's credential (IAM role, Kubernetes RBAC, GitHub App permissions, DB user) grants more than the tool needs; a "read-only" agent holding write-capable credentials | Critical |
| AIT2 | Limits enforced only in the prompt | Restrictions such as "never delete" or "only read" exist only in prompt text, with no check in code or credentials | Critical |
| AIT3 | No approval for irreversible or outward actions | Mutations to cloud or cluster, payments or refunds, deletes, posts and messages to people run without a human approval step, a dry-run/shadow default, or an explicit publish flag | Critical |
| AIT4 | Open-ended tools | Shell or code execution, generic HTTP fetch, arbitrary cloud API calls, raw SQL/Cypher tools without an allowlist of verbs, hosts or operations; code execution outside an isolated sandbox | Critical |
| AIT5 | Tool arguments not validated | Arguments not schema-checked; no bounds; path traversal; namespace, account or repo not scoped to an allowlist | Important |
| AIT6 | Tool results unbounded or unlabelled | No size limit or truncation rule; results not marked as untrusted data; raw exceptions with internal detail returned to the model | Important |
| AIT7 | Side-effect tools not idempotent | Retries or loop repeats can double-post, double-refund or re-run a mutation; no idempotency key or dedupe | Important |
| AIT8 | No audit trail of tool calls | Tool calls (name, arguments, caller, outcome) not recorded anywhere durable, with secrets redacted | Important |
| AIT9 | Untrusted MCP servers | Third-party MCP servers unpinned or unreviewed; their tool descriptions trusted as instructions; one credential shared across servers | Important |
| AIT10 | No kill switch | No fast way to disable side effects (flag, config, publish switch) without a redeploy | Important |

### Not a finding when

One line per check, keyed by ID.

- **AIT1**: Each tool's credential is scoped to exactly what it needs, and a read-only agent runs under a role that has no write permissions at the cloud, cluster or database layer.
- **AIT2**: The same restriction is also enforced in code or credentials (verb allowlist, read-only role, denied operation), with the prompt only restating it.
- **AIT3**: Side effects are off by default (shadow or dry-run mode) and happen only with an explicit publish flag or a human approval step, or the tool is read-only.
- **AIT4**: A generic tool is bounded by a read-only role plus an allowlisted verb, host or operation set enforced in code (for example a cloud-call tool limited to describe/list verbs under a read-only IAM role), or code runs in an isolated sandbox.
- **AIT5**: Arguments are schema-validated with bounds, and paths, namespaces, accounts or repos are checked against an allowlist in code.
- **AIT6**: Results are size-capped or oversize results are refused, are labelled as data, and errors are sanitised before they reach the model.
- **AIT7**: The tool is read-only, or mutations carry an idempotency key or dedupe check, or a shadow default means repeats cannot post.
- **AIT8**: Every question and tool call (name, arguments, outcome, cost) is written to a durable audit log with secrets redacted.
- **AIT9**: MCP servers are pinned and reviewed, tool descriptions are not treated as instructions, and each server gets its own scoped credential, or no third-party MCP server is used.
- **AIT10**: A flag, config value or publish switch that can be flipped without a redeploy disables side effects, or shadow mode is the default and its publish flag is likewise flippable at runtime rather than hard-wired in the deployed job.

## Common Mistakes

| Mistake | Instead |
|---------|---------|
| Recommending stronger prompt wording ("never delete anything") as the fix | Name an enforcement point: narrower credentials, verb or host allowlist, approval gate, publish flag. Prompt text is defence in depth only |
| Flagging a read-only role plus allowlisted verbs on a generic cloud-call tool as AIT4 | That is the safe pattern; do not report it |
| Flagging shadow mode with an explicit `--publish` as missing approval or kill switch | It satisfies AIT3, and AIT10 when the flag can be flipped without a redeploy; do not report it |
| Accepting a publish flag hard-wired into the deployed job as the kill switch | If turning side effects off needs a redeploy, AIT10 is still a finding |
| Flagging every tool or every LLM call | Report only tools where a model decision can reach harm and no enforcement exists |
| Reporting generic IAM, API-design or database issues | Leave them to the backend or infra domains; report only agent-specific concerns |
| Phrasing a finding so it only makes sense in one framework | Describe the behaviour; name framework idioms only as examples |
| Rating Critical without checking what the credential can actually do | Confirm the credential's real permissions before assigning severity |
