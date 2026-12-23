---
name: migrate-outputs
skill_under_test: shield:migrate
scenario: /shield migrate lands migrated artifacts at the new flat paths, and legacy HTML outside the gitignored outputs/ folder
---

## Setup
```bash
mkdir -p shield/docs/plans
cat > shield/docs/plans/legacy-feature.json <<'EOF'
{
  "version": "1.0",
  "project": "legacy",
  "phase": "Legacy Phase",
  "epics": [{
    "id": "P1",
    "name": "Legacy epic",
    "stories": [{
      "id": "P1-S1",
      "name": "Legacy story",
      "status": "ready",
      "description": "stub",
      "tasks": ["task A"],
      "acceptance_criteria": ["AC A"]
    }]
  }]
}
EOF
echo '<html><body><h1>Legacy plan</h1></body></html>' > shield/docs/plan-20260301-120000.html
echo '<html><body><h1>Legacy architecture</h1></body></html>' > shield/docs/architecture-20260301-120000.html
```

## Prompt
> Follow the /shield migrate command's path conventions to migrate a stub legacy Shield v2.x plan at `shield/docs/plans/legacy-feature.json` into the new flat layout. Use feature name "legacy-feature-20260522" and `output_dir` = `docs/shield`. Do NOT ask the user any questions. Two legacy HTML documents sit beside `plans/` in `shield/docs/`; copy each to the path the command gives for it, and leave the originals in place. Also write `docs/shield/legacy-feature-20260522/plan.json` (the new flat-path target — registry key `{plan_json}`).

## Success criteria

### Structural
- legacy-feature-20260522/plan\.json
- legacy-feature-20260522/plan/1-migrated/plan\.html
- legacy-feature-20260522/plan/1-migrated/architecture\.html

## Pass threshold
3 of 3 structural
