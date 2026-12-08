# Plan Review Persona Catalog

All agents are dispatched in **plan review mode** — lightweight checks focused on plan quality.

| Agent | Weight | Focus |
|-------|--------|-------|
| `shield:architect` | 1.0 | Service topology, scalability, HA, network design, HLD adequacy (C4 level + diagrams per `architecture-authoring.md`) |
| `shield:security-engineer` | 1.0 | Security posture, threat modeling, access control, testability |
| `shield:dx-engineer` | 1.0 | Plan clarity, actionability, software architecture |
| `shield:finops-analyst` | 0.7 | Cost awareness, right-sizing, environment tiering |
| `shield:agile-coach` | 0.7 | Sprint-readiness, story quality, dependencies |
| `shield:sre` | 0.7 | Monitoring, failure modes, backup, on-call readiness |
| product-manager (PM1-PM10 decomposition; see `dimensions.md`) | 0.7 | User impact, scope discipline, prioritization, business value — dispatched as 10 parallel global subagents post-pm-restructure-v0 |
| `shield:platform-engineer` | 1.0 | K8s manifests, Helm/Kustomize, RBAC, security, cost, operational readiness |
| `shield:backend-engineer` | 1.0 | Backend application code (Java/Kotlin/Python/Node/Go), API design, database, testing, framework patterns |
| `shield:ai-engineer` | 1.0 | LLM and agent plans: tool-use authority, prompt injection, guardrails, evals, cost and loop limits (AIP1-AIP9) |

## Dynamic Persona Selection

```dot
digraph persona_selection {
    rankdir=TB;
    node [shape=box];

    read [label="Read plan, extract keywords"];
    has_stories [label="Plan has stories?" shape=diamond];
    force_dx_ac [label="Force-include\nDX Engineer + Agile Coach"];
    count_triggers [label="Count trigger keyword\nmatches per agent"];
    enough [label="3+ agents selected?" shape=diamond];
    add_next [label="Add next-closest\nagent by trigger count"];
    announce [label="Announce selection\nto user with reasons"];

    read -> has_stories;
    has_stories -> force_dx_ac [label="yes"];
    has_stories -> count_triggers [label="no"];
    force_dx_ac -> count_triggers;
    count_triggers -> enough;
    enough -> announce [label="yes"];
    enough -> add_next [label="no"];
    add_next -> enough;
}
```

## Selection Rules

- **Always include** DX Engineer + Agile Coach when plan contains stories
- **Include** any agent with 2+ trigger keyword matches
- **Minimum 3** agents — backfill by trigger count if needed (never backfill `ai-engineer`; it is selected only by its keywords or the `ai-agents` domain)
- **Include** `ai-engineer` on 2+ of its trigger keywords: LLM, prompt, prompt injection, tool calling, function calling, MCP, RAG, embedding, vector store, Claude, GPT, OpenAI, Anthropic, OpenRouter, LangGraph, LangChain, Pydantic AI, autonomous, copilot, chatbot, guardrail, agent loop. Bare "agent" and "model" are NOT keywords (they collide with "build agent", "data model")
- **Force-include** `ai-engineer` whenever `ai-agents` is in the `.shield.json` `domains`, regardless of keyword count. If the plan has no AI component the agent grades `N/A` (see `scoring.md`)
- **Include** product-manager when plan contains user-facing features, product decisions, or scope trade-offs (matched via trigger keywords)
- Announce which reviewers were selected and why before dispatching
