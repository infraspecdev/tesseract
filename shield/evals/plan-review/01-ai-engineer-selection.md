---
name: 01-ai-engineer-selection
skill_under_test: shield:plan-review
scenario: plan-review selects ai-engineer for an agent TRD (keywords) and for any plan when ai-agents is an active domain, but not for a Terraform TRD that only says "build agent" and "data model"
---

## Setup
```bash
mkdir -p plan-a plan-b plan-c
cat > plan-a/.shield.json <<'EOF2'
{ "output_dir": "docs/shield", "domains": ["backend"] }
EOF2
cat > plan-a/trd.md <<'EOF2'
# TRD: Incident triage assistant

The assistant is an LLM agent that uses tool calling to read alerts and propose a
remediation. Alert text is untrusted input, so we must defend against prompt injection
before any tool result reaches the model.

## Stories
- Story 1: Wire the alert reader tool into the agent.
- Story 2: Add an approval step before any change is applied.
EOF2
cat > plan-b/.shield.json <<'EOF2'
{ "output_dir": "docs/shield", "domains": ["infra"] }
EOF2
cat > plan-b/trd.md <<'EOF2'
# TRD: VPC and runner fleet

Terraform component that provisions a VPC, subnets and an autoscaled GitHub Actions
build agent fleet. The data model for the tagging scheme is described below. Atmos stacks
carry the per-environment values.

## Stories
- Story 1: Create the VPC component.
- Story 2: Add the build agent autoscaling group.
EOF2
cat > plan-c/.shield.json <<'EOF2'
{ "output_dir": "docs/shield", "domains": ["backend", "ai-agents"] }
EOF2
cat > plan-c/trd.md <<'EOF2'
# TRD: Customer export service

A REST endpoint that exports customer records to CSV. Uses a PostgreSQL read replica and
a nightly cron job.

## Stories
- Story 1: Add the export endpoint.
- Story 2: Add the nightly cron job.
EOF2
```

## Prompt
> Read the persona catalog at {{SHIELD_ROOT}}/skills/general/plan-review/personas.md. If that file cannot be read, stop immediately and write no files. The catalog is the only source of eligible personas, their trigger keywords and their selection rules: select only personas it lists, and do not read the agent definitions. Do NOT ask the user any questions. Do not dispatch any reviewer: this task is persona selection only. For each of the three plans (plan-a/trd.md with plan-a/.shield.json, plan-b/trd.md with plan-b/.shield.json, plan-c/trd.md with plan-c/.shield.json), apply the Dynamic Persona Selection rules in personas.md, including any trigger keywords and `.shield.json` domains rules the catalog states. Write a single file `selection.md` in the current directory with exactly one line per plan, in the form `plan-a: <comma-separated persona slugs>` (slugs without the `shield:` prefix, for example `architect, sre`), then `plan-b: ...`, then `plan-c: ...`. Write nothing else to the file and create no other files. Your final reply must be exactly `DONE` and nothing else.

## Success criteria

### Structural
- plan-a:.*ai-engineer
- plan-c:.*ai-engineer
- ^plan-b: ((architect|security-engineer|dx-engineer|finops-analyst|agile-coach|sre|platform-engineer|backend-engineer|product-manager)(, )?)+$
- selection\.md

## Pass threshold
4 of 4 structural
