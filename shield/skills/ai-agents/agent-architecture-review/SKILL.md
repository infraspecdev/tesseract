---
name: ai-agents-architecture-review
description: Use when reviewing how an LLM agent is structured, including whether an open loop is warranted, the split between code and model, loop termination, failure handling, context limits, multi-agent boundaries, prompt versioning and testability without the model. Skip for code with no model calls.
---

# Agent Architecture Review

## Overview

Review the design of an LLM application: how much autonomy it gives the model, where code ends and the model begins, how runs terminate and fail, and whether the logic can be tested without a live model. The best designs let code collect evidence, the model judge it in a strict schema, and code verify before acting. Recognise that pattern and do not flag it.

## When to Use

- Code contains an agent loop, workflow or pipeline that calls a model
- A change adds a model call, sub-agent, memory or retrieval step
- A plan or change alters how prompts, models or SDKs are wired in

## When NOT to Use

- No LLM call sites in scope (report "no LLM usage detected")
- Injection, output handling, secrets, consumption limits: use `ai-agents-llm-security-review`
- Tool permissions, approval, audit: use `ai-agents-tools-and-agency-review`
- Generic code quality, API design, database concerns: backend domain

## Review Process

1. Locate the LLM surface: model call sites, the agent loop, prompt templates, tool definitions, entry points that start a run.
2. Sketch the run: what code does, what the model decides, what code checks afterwards, and how the run ends.
3. Walk the Evaluation Points. Read each "Not a finding when" line before raising a finding.
4. A finding needs a concrete consequence (runaway run, silent data loss, untestable logic). Do not flag every LLM call or open loop; unclear cases are Warnings.
5. Mark checks that do not apply as `N/A — <reason>`; AIA7 is `N/A — single-agent code` when only one agent exists.
6. Recommendations name a concrete change in code or structure, not stronger prompt wording.

Output: use the output format defined by the calling agent. This file defines only the checks.

## Evaluation Points

| # | Check | What to look for | Severity |
|---|-------|------------------|----------|
| AIA1 | Autonomy fits the task | An open agent loop where the steps are known in advance and a fixed workflow would do; deterministic work (collection, classification, verification) handed to the model | Important |
| AIA2 | Code/model boundary | No clear split where code gathers evidence, the model judges, and code verifies before acting | Important |
| AIA3 | Loop termination | No step cap, no stop condition, no no-progress detection, no wall-clock limit on the run | Critical if side-effect tools are reachable, else Important |
| AIA4 | Failure handling | Provider errors, timeouts, rate limits, malformed output and tool errors not handled; no backoff; acting on partial output; no fallback or clear failure result | Important |
| AIA5 | Context management | Evidence silently truncated at context limits; large tool outputs dumped whole; no paging or summarising strategy | Important |
| AIA6 | State and memory scope | Conversation or run state with no defined owner, scope per user or tenant, or retention | Warning |
| AIA7 | Multi-agent boundaries | Sub-agents without explicit inputs and outputs; one agent's output trusted as instructions by another; shared mutable state with no owner. N/A for single-agent code | Important |
| AIA8 | Prompts not versioned | Prompts built inline across the code instead of templates in files; prompt version not recorded with the run or trace | Warning |
| AIA9 | Model and SDK coupling | Model id or provider hard-coded at many call sites; framework SDK imported throughout the core instead of behind an adapter | Warning |
| AIA10 | Untestable without the model | No seam to replace the model with a fake or recorded responses; tool and orchestration logic has no deterministic tests | Important |

### Not a finding when

One line per check, keyed by ID.

- **AIA1**: The task needs open-ended exploration whose steps cannot be known in advance, or the model is used only for judgement while code does collection and verification.
- **AIA2**: Code collects the evidence, the model explains or judges it in a strict schema with citations, and code verifies citations, secrets and edits before posting or acting (the evidence, explain, verify pattern).
- **AIA3**: The loop has a step cap (for example `max_steps`), a stop condition and a wall-clock or token limit, or the flow is a fixed workflow with no loop.
- **AIA4**: Provider errors, timeouts and malformed output are caught, retried with backoff where sensible, and end in a clear failure result rather than acting on partial output.
- **AIA5**: Oversize tool results are refused or paged, truncation is explicit and visible to the model or user, or inputs are bounded by construction.
- **AIA6**: State is scoped per user or tenant with a named owner and retention, or the run is stateless.
- **AIA7**: Sub-agents exchange explicit typed inputs and outputs, treat each other's output as data, and share no mutable state without an owner.
- **AIA8**: Prompts live as templates in files and the prompt version is recorded with the run or trace, or the application has a single short prompt in one place.
- **AIA9**: Provider and model id come from config at one seam, or import-linter-style contracts (or equivalent) keep SDKs out of the core behind an adapter.
- **AIA10**: The model sits behind a seam that tests can replace with a fake or recorded responses, and tool and orchestration logic has deterministic tests.

## Common Mistakes

| Mistake | Instead |
|---------|---------|
| Flagging every LLM call or every open loop | Report only where a concrete consequence exists; a bounded loop for exploratory work is fine |
| Recommending a prompt change as the fix for a structural problem | Recommend the code change: step cap, verification step, adapter seam, schema |
| Flagging the evidence, explain, verify pattern as weak autonomy or missing boundary | That is the target design; do not report it |
| Marking AIA7 on single-agent code | Report `N/A — single-agent code` |
| Reporting generic code quality, API design or database findings | Leave them to the backend domain; report only AI-specific concerns |
| Phrasing a finding so it only makes sense in one framework | Describe the behaviour; name framework idioms only as examples |
| Rating AIA3 Critical without checking tool reachability | Critical only if side-effect tools are reachable; otherwise Important |
