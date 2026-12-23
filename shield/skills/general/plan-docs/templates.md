# Plan Docs — Templates

The TRD template lives in `trd-template.md`.

## Markdown Detailed Plan Template

```markdown
# Phase {N}: {Name} — Detailed Plan

**Week {X}** | {one-line summary}

> **EPIC:** `to create` — [EPIC] {Project} | Phase {N}: {Name}
> **Status:** —
> **Assignee:** —
> **Timeline:** Week {X}

## Infrastructure

| Resource | ID / Value | Status |
|---|---|---|
| {resource} | `{id}` {details} | Exists |
| {resource} | {description} | **To create** |

---

## Stories

| # | Story | ClickUp | Status | Assignee |
|---|---|---|---|---|
| 1 | [{Story name}](#story-1-story-name) | `to create` | ready for dev | — |

---

### Story 1: {Descriptive name}

`to create` · `ready for dev` · Week {X}, Day {Y}

{2-3 sentences describing what needs to happen and why.}

#### Tasks
- [ ] {Concrete action with resource IDs}
- [ ] {Another specific action}

#### Existing Infrastructure
| Resource | ID | Notes |
|---|---|---|
| {resource} | `{id}` | Exists |

#### Acceptance Criteria
- [ ] {Verifiable outcome}
- [ ] {Another verifiable outcome}

[CU:] <!-- ClickUp ID populated after sync -->

---

## Phase Success Criteria
- [ ] {Overall acceptance criterion}
```

## Markdown Architecture / ADR Template

```markdown
# Phase {N}: {Name}

**Timeline:** Week {X} ({duration}) | **Month {M}** | **Depends on:** {deps}

### Problem

{1-2 paragraphs on what's broken or missing}

### Context

**Existing Infrastructure:**

| Resource | Details | Status |
|---|---|---|
| {resource} | `{id}` {description} | Exists |
| {resource} | {description} | **To create** |

> **Key Insight:** {important context that affects the approach}

### Solution

**Approach:** {1-2 paragraphs describing the solution}

```
{ASCII architecture diagram}
```

**What changes:**

| Component | Action |
|---|---|
| {component} | {what happens} |

**What does NOT change:**
- {thing that stays the same}

### Deliverables
- {concrete output}

### Rollback Strategy

{How to undo if needed}
```
