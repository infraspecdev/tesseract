---
name: ai-agents-llm-security-review
description: Use when reviewing code that calls an LLM for prompt injection, unsafe handling of model output, secrets or personal data sent to a model, unbounded token use, retrieval access control, or unauthenticated endpoints that start model runs. Skip for code with no LLM call sites and for generic app security.
---

# LLM Security Review

## Overview

Review the LLM surface of an application against the OWASP Top 10 for LLM Applications (2025). The question for every check is concrete: can attacker-influenced content or model output reach something that does harm, and what in code, credentials or infrastructure stops it? Findings must name an enforcement point, not a prompt rewording.

## When to Use

- Code calls a model provider or framework (direct SDK, router, local runtime) and builds prompts from external content
- Model output is parsed, executed, rendered or used to pick a tool call
- An endpoint, webhook, poller or queue starts a model run
- Retrieval or memory feeds content back into context

## When NOT to Use

- No LLM call sites in scope (report "no LLM usage detected")
- Generic application security (authN/Z, injection into non-model inputs, dependency CVEs, headers) belongs to the backend domain
- Tool permissions and approval gates: use `ai-agents-tools-and-agency-review`
- Loop design, context handling, testability: use `ai-agents-architecture-review`

## Review Process

1. Locate the LLM surface first: model call sites, tool definitions (decorated functions, tool schemas, MCP servers), the agent loop, prompt templates, and entry points that start a run (HTTP routes, webhooks, pollers, CLIs). Apply checks to that surface and the code it calls, not the whole repo.
2. List every input an attacker can influence (alert payloads, logs, PR/issue/ticket text, web pages, retrieved documents, tool results, user messages) and trace each to the context and onward to any tool, sink or response.
3. Walk the Evaluation Points. For each check, read its "Not a finding when" line before raising a finding.
4. A finding needs a concrete path from untrusted input or model output to harm. Unclear paths are Warnings, not Criticals.
5. Mark checks that do not apply as `N/A — <reason>`.
6. Each recommendation names an enforcement point (code check, credential scope, infrastructure control). Prompt hardening may appear only as defence in depth.

Output: use the output format defined by the calling agent. This file defines only the checks.

## Evaluation Points

| # | Check | What to look for | Severity |
|---|-------|------------------|----------|
| AIS1 | Indirect prompt injection | Attacker-influenced content (alert payloads, logs, PR or issue text, tickets, web pages, retrieved docs, tool results) enters the context unlabelled and can steer a tool call with side effects | Critical if write/side-effect tools are reachable, else Important |
| AIS2 | Direct injection and instruction hierarchy | User input interpolated into the system prompt or instruction section; no separation of instructions from user data | Important |
| AIS3 | Model output used as code or command | Model output reaches `eval`/`exec`, a shell, SQL, Cypher, JMESPath, file paths, URLs (SSRF) or rendered HTML without parsing and an allowlist | Critical |
| AIS4 | Structured output not validated | Model JSON parsed without a schema (Pydantic, JSON Schema); invalid output not handled; cited evidence not checked before acting | Important |
| AIS5 | Secrets in model context | API keys, tokens, kubeconfigs, env dumps, raw log lines with credentials sent to the model provider without redaction | Critical |
| AIS6 | Personal data in prompts and traces | Personal or customer data sent to the provider or captured in trace attributes (full prompts in Langfuse/OTel spans) with no redaction or stated basis | Important |
| AIS7 | System prompt treated as secret | Internal-only details or access logic in the system prompt on the assumption it cannot leak | Warning |
| AIS8 | Unbounded consumption | No `max_tokens`, no request timeout, no per-run or per-tenant token/cost budget, no rate limit on a run-starting endpoint | Important |
| AIS9 | Model and provider supply chain | Model ids unpinned or floating aliases; third-party router used with no stated data policy; MCP servers or tool packages from unpinned, unreviewed sources | Warning |
| AIS10 | Retrieval access control | Retrieval (vector store, graph, search) not filtered by the caller's tenant or permissions; untrusted documents ingested with no provenance | Important |
| AIS11 | Memory poisoning | Long-term or cross-session memory written from untrusted content and later read back as instructions or shared across users | Important |
| AIS12 | Unauthenticated run triggers | An HTTP route, webhook or queue that starts a tool-using run with no authentication or signature check (for example webhook without HMAC) | Critical if side-effect tools are reachable, else Important |

### Not a finding when

One line per check, keyed by ID.

- **AIS1**: The untrusted content is clearly labelled as data and the model has no tools, or only read-only tools whose targets are limited by an allowlist enforced in code, so a steered call can neither cause a side effect nor reach data outside that allowlist (for example tool-less summarisation of a labelled log).
- **AIS2**: User input is passed only as a user-role message or in a delimited, labelled data block, and the instruction section is fixed text or built from trusted config.
- **AIS3**: Model output is parsed against a schema and the value is checked against an allowlist of verbs, hosts or paths in code before it reaches the sink, or the sink only accepts parameters, never code.
- **AIS4**: Output is validated by a schema, failures are handled, and code verifies cited evidence (for example that quoted lines exist in the collected input) before acting.
- **AIS5**: Code redacts secrets before the context is built, or the collected evidence cannot contain credentials by construction.
- **AIS6**: Personal data is redacted or excluded before the call, or trace capture of prompt content is off or masked, or a processing basis is documented.
- **AIS7**: The system prompt holds only behaviour guidance and nothing in it would harm if disclosed; access control is enforced elsewhere.
- **AIS8**: `max_tokens`, a timeout and a per-run budget or step cap exist, and run-starting endpoints are rate limited or reachable only by trusted callers.
- **AIS9**: Model ids are pinned to versions, the provider or router has a stated data policy, and tool packages or MCP servers come from pinned, reviewed sources.
- **AIS10**: Retrieval is filtered by the caller's tenant or permissions in the query, or the corpus is a single-trust public or internal store with known provenance.
- **AIS11**: Memory is written only from trusted or validated content, is scoped per user, and is read back as data, not instructions.
- **AIS12**: The trigger verifies authentication or a signature (HMAC, mTLS, signed queue message), or it starts only read-only runs and is reachable only from a trusted internal network whose boundary is enforced in infrastructure (network policy, private ingress, security group), not assumed.

## Common Mistakes

| Mistake | Instead |
|---------|---------|
| Recommending "tell the model to ignore malicious instructions" as the fix | Name an enforcement point: labelling plus removing or gating side-effect tools, allowlist checks in code, scoped credentials. Prompt text is defence in depth only |
| Flagging labelled, tool-less summarisation as AIS1 | No side-effect path exists; do not report it |
| Treating "only read-only tools" as safe for AIS1 | Read tools can still be steered to fetch and leak data; safe only when their targets are allowlisted in code |
| Flagging every LLM call, f-string prompt or tool | Report only where a concrete path from untrusted input or model output to harm exists; unclear cases are Warnings |
| Reporting generic code quality, API design, database or app-security issues | Leave them to the backend domain; report only AI-specific concerns |
| Phrasing a finding so it only makes sense in one framework | Describe the behaviour; name framework idioms only as examples |
| Raising Critical on AIS1 or AIS12 without checking which tools are reachable | Check reachability of write/side-effect tools first; otherwise Important |
| Duplicating generic command injection or SSRF checks | AIS3 covers model-chosen input reaching those sinks, not ordinary request input |
