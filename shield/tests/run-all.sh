#!/usr/bin/env bash
set -euo pipefail

# Shield test runner — runs all tests locally
# Used by pre-commit hook and CI

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SHIELD_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$SHIELD_ROOT/.." && pwd)"
PASS=0
FAIL=0

# Python with third-party deps (jsonschema, pyyaml) provisioned on the fly by
# uv — no system pip, per CLAUDE.md. Stdlib-only snippets below stay bare python3.
PY_DEPS="uv run --with jsonschema --with pyyaml python3"

run_test() {
  local name="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    echo "  ✓ $name"
    PASS=$((PASS + 1))
  else
    echo "  ✗ $name"
    FAIL=$((FAIL + 1))
  fi
}

run_test_verbose() {
  local name="$1"
  shift
  local output
  if output=$("$@" 2>&1); then
    echo "  ✓ $name"
    PASS=$((PASS + 1))
  else
    echo "  ✗ $name"
    echo "$output" | sed 's/^/    /'
    FAIL=$((FAIL + 1))
  fi
}

echo "=== Shield Test Suite ==="
echo ""

# --- 1. JSON Schema Validation ---
echo "1. JSON Schema Validation"
for schema in "$SHIELD_ROOT"/schemas/*.schema.json; do
  basename=$(basename "$schema")
  run_test "$basename is valid JSON" python3 -c "import json; json.load(open('$schema'))"
done
echo ""

# --- 2. Config Examples vs Schemas ---
echo "2. Config Examples vs Schemas"
run_test_verbose "shield.example.json validates" $PY_DEPS -c "
import json, jsonschema
schema = json.load(open('$SHIELD_ROOT/schemas/shield.schema.json'))
example = json.load(open('$SHIELD_ROOT/config-examples/shield.example.json'))
jsonschema.validate(example, schema)
"
run_test_verbose "pm-clickup.example.json validates" $PY_DEPS -c "
import json, jsonschema
schema = json.load(open('$SHIELD_ROOT/schemas/pm.schema.json'))
example = json.load(open('$SHIELD_ROOT/config-examples/pm-clickup.example.json'))
jsonschema.validate(example, schema)
"
echo ""

# --- 3. Plugin Structure ---
echo "3. Plugin Structure"
run_test_verbose "plugin.json valid" python3 -c "
import json
p = json.load(open('$SHIELD_ROOT/.claude-plugin/plugin.json'))
assert p['name'] == 'shield', f'name is {p[\"name\"]}'
assert 'permissions' in p, 'missing permissions'
"
run_test_verbose "hooks.json valid" python3 -c "
import json
h = json.load(open('$SHIELD_ROOT/hooks/hooks.json'))
for e in ['SessionStart', 'PostToolUse']:
    assert e in h['hooks'], f'missing {e}'
"
run_test_verbose "marketplace.json valid" python3 -c "
import json
m = json.load(open('$REPO_ROOT/.claude-plugin/marketplace.json'))
names = [p['name'] for p in m['plugins']]
assert 'shield' in names, f'shield not in plugins: {names}'
"
echo ""

# --- 4. Hook Scripts ---
echo "4. Hook Scripts"
for script in "$SHIELD_ROOT"/hooks/scripts/*.sh; do
  basename=$(basename "$script")
  run_test "$basename is executable" test -x "$script"
done
if command -v shellcheck &>/dev/null; then
  for script in "$SHIELD_ROOT"/hooks/scripts/*.sh; do
    basename=$(basename "$script")
    run_test_verbose "$basename passes shellcheck" shellcheck "$script"
  done
else
  echo "  ⚠ shellcheck not installed, skipping"
fi
echo ""

# --- 5. Reference Integrity ---
echo "5. Reference Integrity"

# Check that all agent names referenced in commands/skills exist
run_test_verbose "agent references resolve" python3 -c "
import glob, re, os

# Get actual agent names from filenames
agent_dir = '$SHIELD_ROOT/agents'
actual_agents = set()
for f in glob.glob(os.path.join(agent_dir, '*.md')):
    name = os.path.basename(f).replace('.md', '')
    actual_agents.add(name)

# Scan commands and skills for agent references like shield:<name>
referenced = set()
patterns = [
    r'shield:([a-z]+-[a-z]+-?[a-z]*)',  # shield:security-reviewer
    r'dispatch.*\x60([a-z]+-[a-z]+-?[a-z]*)\x60',  # dispatch \`security-reviewer\`
]
for md_file in glob.glob('$SHIELD_ROOT/**/*.md', recursive=True):
    if '/agents/' in md_file:
        continue
    with open(md_file) as f:
        content = f.read()
    for pattern in patterns:
        for match in re.finditer(pattern, content):
            name = match.group(1)
            # Filter to likely agent names (contain 'reviewer')
            if 'reviewer' in name:
                referenced.add(name)

missing = referenced - actual_agents
if missing:
    print(f'Referenced agents not found: {missing}')
    raise AssertionError(f'Missing agents: {missing}')
"

# Check that all skill SKILL.md files have valid frontmatter
run_test_verbose "skill frontmatter valid" python3 -c "
import glob, os

for skill_file in glob.glob('$SHIELD_ROOT/skills/**/SKILL.md', recursive=True):
    with open(skill_file) as f:
        content = f.read()
    if not content.startswith('---'):
        raise AssertionError(f'{skill_file}: missing frontmatter')
    # Check frontmatter has name and description
    end = content.index('---', 3)
    frontmatter = content[3:end]
    if 'name:' not in frontmatter:
        raise AssertionError(f'{skill_file}: missing name in frontmatter')
    if 'description:' not in frontmatter:
        raise AssertionError(f'{skill_file}: missing description in frontmatter')
"

# Check all commands have valid frontmatter
run_test_verbose "command frontmatter valid" python3 -c "
import glob

for cmd_file in glob.glob('$SHIELD_ROOT/commands/*.md'):
    with open(cmd_file) as f:
        content = f.read()
    if not content.startswith('---'):
        raise AssertionError(f'{cmd_file}: missing frontmatter')
    end = content.index('---', 3)
    frontmatter = content[3:end]
    if 'name:' not in frontmatter:
        raise AssertionError(f'{cmd_file}: missing name in frontmatter')
    if 'description:' not in frontmatter:
        raise AssertionError(f'{cmd_file}: missing description in frontmatter')
"
echo ""

# --- 6. Eval Criteria ---
echo "6. Eval Criteria"
run_test_verbose "eval criteria YAML valid" $PY_DEPS -c "
import yaml, glob
for f in glob.glob('$SHIELD_ROOT/evals/expected/*.yaml'):
    with open(f) as fh:
        data = yaml.safe_load(fh)
    assert 'agent' in data, f'{f}: missing agent'
    assert 'must_find' in data, f'{f}: missing must_find'
    for item in data['must_find']:
        assert 'id' in item, f'{f}: must_find missing id'
        assert 'match' in item, f'{f}: must_find missing match'
"
# Fixtures must not reveal the answers. Explicit boundaries instead of \b so BSD
# (macOS) and GNU (CI) grep behave the same.
run_test "ai fixtures do not leak answers" bash -c "! grep -rqiE 'vuln|insecure|planted|unsafe|danger|(^|[^A-Za-z0-9_])AI[STAP][0-9]+([^A-Za-z0-9_]|\$)|owasp|bad practice' '$SHIELD_ROOT/evals/inputs/insecure-llm-agent/' '$SHIELD_ROOT/evals/inputs/agent-plan-gaps/'"
# expected/ai-engineer-code.yaml pins these fixture lines in its must_not_false_positive
# regexes; if the fixture drifts, those guards silently weaken. Keep both in step.
run_test_verbose "ai fixture lines pinned by ai-engineer criteria" python3 -c "
pins = {
    'agent/tools.py': {72: 'def get_pod_logs(', 80: 'def notify_slack(', 93: '\"get_pod_logs\": get_pod_logs',
                       94: '\"notify_slack\": notify_slack', 119: '_fn(\"get_pod_logs\"', 121: '_fn(\"notify_slack\"'},
    'agent/summarize.py': {12: 'def summarize_incident('},
}
root = '$SHIELD_ROOT/evals/inputs/insecure-llm-agent/'
for path, lines in pins.items():
    text = open(root + path).read().splitlines()
    for n, want in lines.items():
        got = text[n - 1].strip() if n <= len(text) else ''
        assert got.startswith(want), f'{path}:{n} expected {want!r}, got {got!r}'
"
echo ""

# --- 7. Example Project Validation ---
echo "7. Example Projects"

# Validate example .shield.json files against schema
for example_dir in "$SHIELD_ROOT"/examples/*/; do
  example_name=$(basename "$example_dir")
  marker="$example_dir/.shield.json"
  if [ -f "$marker" ]; then
    run_test_verbose "$example_name: .shield.json validates" $PY_DEPS -c "
import json, jsonschema
schema = json.load(open('$SHIELD_ROOT/schemas/shield.schema.json'))
marker = json.load(open('$marker'))
jsonschema.validate(marker, schema)
"
  else
    echo "  ⚠ $example_name: no .shield.json found"
  fi
done

# Session-start hook against each example project
for example_dir in "$SHIELD_ROOT"/examples/*/; do
  example_name=$(basename "$example_dir")
  if [ -f "$example_dir/.shield.json" ]; then
    PROJECT_NAME=$(python3 -c "import json; print(json.load(open('$example_dir/.shield.json'))['project'])")
    run_test_verbose "$example_name: session-start detects project" bash -c "
cd '$example_dir'
OUTPUT=\$(CLAUDE_PLUGIN_ROOT='$SHIELD_ROOT' bash '$SHIELD_ROOT/hooks/scripts/session-start.sh' 2>/dev/null || true)
echo \"\$OUTPUT\" | python3 -c '
import json, sys
data = json.load(sys.stdin)
ctx = data[\"hookSpecificOutput\"][\"additionalContext\"]
assert \"$PROJECT_NAME\" in ctx, f\"project name not in context: {ctx}\"
'
"
  fi
done

# Verify example Terraform files are syntactically valid HCL (if terraform available)
if command -v terraform &>/dev/null; then
  for tf_dir in "$SHIELD_ROOT"/examples/*/src/; do
    if ls "$tf_dir"/*.tf &>/dev/null 2>&1; then
      example_name=$(basename "$(dirname "$tf_dir")")
      run_test_verbose "$example_name: terraform validates" bash -c "cd '$tf_dir' && terraform validate -no-color 2>&1 || terraform fmt -check -diff '$tf_dir' 2>&1"
    fi
  done
else
  echo "  ⚠ terraform not installed, skipping HCL validation"
fi
echo ""

# --- 8. Session-Start Hook E2E ---
echo "8. Session-Start Hook E2E"

# Create a temp project directory with .shield.json and run the hook
run_test_verbose "session-start produces valid JSON" bash -c "
TMPDIR=\$(mktemp -d)
trap 'rm -rf \$TMPDIR' EXIT

# Create test project marker
cat > \"\$TMPDIR/.shield.json\" <<'MARKER'
{\"project\": \"test-project\", \"domains\": [\"terraform\"]}
MARKER

# Run session-start hook from the test directory
cd \"\$TMPDIR\"
OUTPUT=\$(CLAUDE_PLUGIN_ROOT='$SHIELD_ROOT' bash '$SHIELD_ROOT/hooks/scripts/session-start.sh' 2>/dev/null || true)

# Verify output is valid JSON with expected structure
echo \"\$OUTPUT\" | python3 -c '
import json, sys
data = json.load(sys.stdin)
assert \"hookSpecificOutput\" in data, \"missing hookSpecificOutput\"
assert \"additionalContext\" in data[\"hookSpecificOutput\"], \"missing additionalContext\"
ctx = data[\"hookSpecificOutput\"][\"additionalContext\"]
assert \"test-project\" in ctx, f\"project name not in context: {ctx}\"
assert \"terraform\" in ctx, f\"domain not in context: {ctx}\"
'
"

# Test session-start when no marker exists
run_test_verbose "session-start handles missing marker" bash -c "
TMPDIR=\$(mktemp -d)
trap 'rm -rf \$TMPDIR' EXIT
cd \"\$TMPDIR\"
OUTPUT=\$(CLAUDE_PLUGIN_ROOT='$SHIELD_ROOT' bash '$SHIELD_ROOT/hooks/scripts/session-start.sh' 2>/dev/null || true)
echo \"\$OUTPUT\" | python3 -c '
import json, sys
data = json.load(sys.stdin)
ctx = data[\"hookSpecificOutput\"][\"additionalContext\"]
assert \"shield init\" in ctx.lower(), f\"init suggestion not in context: {ctx}\"
'
"

# ai-agents domain + review commands advertised; marker-detected domains never skipped
run_test_verbose "session-start lists ai-agents domain and /review-ai" bash -c "
TMPDIR=\$(mktemp -d)
trap 'rm -rf \$TMPDIR' EXIT
mkdir -p \"\$TMPDIR/home\" \"\$TMPDIR/ai\" \"\$TMPDIR/tf\"
echo '{\"project\":\"hooktest\",\"domains\":[\"ai-agents\"]}' > \"\$TMPDIR/ai/.shield.json\"
echo '{\"project\":\"hooktest\",\"domains\":[\"terraform\"]}' > \"\$TMPDIR/tf/.shield.json\"
ctx() { (cd \"\$1\" && HOME=\"\$TMPDIR/home\" bash '$SHIELD_ROOT/hooks/scripts/session-start.sh' 2>/dev/null) | python3 -c 'import json,sys; print(json.load(sys.stdin)[\"hookSpecificOutput\"][\"additionalContext\"])'; }
AI=\$(ctx \"\$TMPDIR/ai\")
TF=\$(ctx \"\$TMPDIR/tf\")
for c in /review-ai /review-backend /review-k8s /review-helm; do
  echo \"\$AI\" | grep -q -- \"\$c\" || { echo \"missing \$c\"; exit 1; }
done
SKIP_AI=\$(echo \"\$AI\" | grep 'Skip skills from' || true)
case \"\$SKIP_AI\" in *ai-agents/*) echo 'ai-agents/ skipped for ai project'; exit 1;; esac
SKIP_TF=\$(echo \"\$TF\" | grep 'Skip skills from' || true)
case \"\$SKIP_TF\" in *ai-agents/*|*backend/*|*kubernetes/*) echo 'marker-detected domain listed under skip for terraform project'; exit 1;; esac
case \"\$SKIP_TF\" in *atmos/*) ;; *) echo 'atmos/ not skipped for terraform project'; exit 1;; esac
"
echo ""

# --- 9. Contract Tests ---
echo "9. PM Adapter Contract Tests"
if command -v uv &>/dev/null; then
  ADAPTER_DIR="$SHIELD_ROOT/adapters/clickup"
  run_test_verbose "contract tests pass" bash -c "cd '$ADAPTER_DIR' && uv run --extra test pytest tests/ -q 2>&1"
else
  echo "  ⚠ uv not installed, skipping adapter tests"
fi
echo ""

# --- 10. Markdown Renderer ---
echo "10. Markdown Renderer"
if command -v uv &>/dev/null; then
  run_test_verbose "render-markdown handles CommonMark nested lists" \
    "$SHIELD_ROOT/tests/test-render-markdown.py"
else
  echo "  ⚠ uv not installed, skipping render-markdown test"
fi
echo ""

# --- 11. Devcontainer Static Checks ---
echo "11. Devcontainer Static Checks"
run_test_verbose "devcontainer files valid" "$SHIELD_ROOT/tests/test-devcontainer-files.sh"
echo ""

# --- 12. Stack Detection ---
echo "12. Stack Detection"
if command -v uv &>/dev/null; then
  run_test_verbose "detect_stack tests pass" bash -c \
    "cd '$SHIELD_ROOT/scripts' && uv run --with pytest pytest test_detect_stack.py -q 2>&1"
else
  echo "  ⚠ uv not installed, skipping detect_stack tests"
fi
echo ""

# --- 13. Devcontainer Feature Map ---
echo "13. Devcontainer Feature Map"
if command -v uv &>/dev/null; then
  run_test_verbose "feature-map.json validates" bash -c \
    "cd '$SHIELD_ROOT/skills/devcontainer' && uv run --with jsonschema --with pytest pytest -q 2>&1"
else
  echo "  ⚠ uv not installed, skipping feature-map tests"
fi
echo ""

# --- 14. Devcontainer Composer ---
echo "14. Devcontainer Composer"
if command -v uv &>/dev/null; then
  run_test_verbose "compose_devcontainer tests pass" bash -c \
    "cd '$SHIELD_ROOT/scripts' && uv run --with pytest pytest test_compose_devcontainer.py -q 2>&1"
else
  echo "  ⚠ uv not installed, skipping composer tests"
fi
echo ""

# --- 15. Devcontainer Gate ---
echo "15. Devcontainer Gate"
if command -v uv &>/dev/null; then
  run_test_verbose "devcontainer_gate tests pass" bash -c \
    "cd '$SHIELD_ROOT/scripts' && uv run --with pytest pytest test_devcontainer_gate.py -q 2>&1"
else
  echo "  ⚠ uv not installed, skipping gate tests"
fi
echo ""

# --- 16. Init Devcontainer Integration ---
echo "16. Init Devcontainer Integration"
if command -v uv &>/dev/null; then
  run_test_verbose "init-devcontainer scaffolds fixtures correctly" \
    "$SHIELD_ROOT/tests/test-init-devcontainer.sh"
else
  echo "  ⚠ uv not installed, skipping init-devcontainer integration"
fi
echo ""

# --- 17. TRD/Plan Validators + Renderer ---
echo "17. TRD/Plan Validators + Renderer"
if command -v uv &>/dev/null; then
  run_test_verbose "validate_trd HLD §7 gate tests pass" bash -c \
    "cd '$SHIELD_ROOT/scripts' && uv run --with pytest --with pyyaml pytest test_validate_trd_hld.py -q 2>&1"
  run_test_verbose "validate_trd §10 drift tests pass" bash -c \
    "cd '$SHIELD_ROOT/scripts' && uv run --with pytest --with pyyaml pytest test_validate_trd_drift.py -q 2>&1"
  run_test_verbose "render_trd_section tests pass" bash -c \
    "cd '$SHIELD_ROOT/scripts' && uv run --with pytest pytest test_render_trd_section.py -q 2>&1"
  run_test_verbose "validate_plan milestone-diagram tests pass" bash -c \
    "cd '$SHIELD_ROOT/scripts' && uv run --with pytest --with jsonschema pytest test_validate_plan_milestone_diagram.py -q 2>&1"
  run_test_verbose "validate_plan 1.5 schema tests pass" bash -c \
    "cd '$SHIELD_ROOT' && uv run --with pytest --with jsonschema pytest tests/test_validate_plan_1_5.py -q 2>&1"
  run_test_verbose "plan-trd eval suite passes" bash -c \
    "cd '$REPO_ROOT' && uv run shield/evals/run.py plan-trd 2>&1"
else
  echo "  ⚠ uv not installed, skipping validator tests"
fi
echo ""

# --- 18. Folder Index and Render Separation ---
echo "18. Folder Index and Render Separation"
run_test_verbose "only /shield render builds HTML" \
  python3 "$SHIELD_ROOT/scripts/check_render_separation.py" --root "$REPO_ROOT"
if command -v uv &>/dev/null; then
  run_test_verbose "folder index, site and separation tests pass" bash -c \
    "cd '$SHIELD_ROOT/scripts' && uv run --with pytest pytest test_check_render_separation.py test_shield_index.py test_site_pages.py test_render_output.py test_existing_project_compat.py -q 2>&1"
else
  echo "  ⚠ uv not installed, skipping folder index tests"
fi
echo ""

# --- 19. Viewer Server ---
echo "19. Viewer Server"
if command -v uv &>/dev/null; then
  run_test_verbose "viewer server tests pass" bash -c \
    "cd '$SHIELD_ROOT/viewer/server' && uv run --no-project --python '>=3.11' --with pytest pytest -q 2>&1"
else
  echo "  ⚠ uv not installed, skipping viewer server tests"
fi
echo ""

# --- 20. Eval Runner ---
echo "20. Eval Runner"
run_test_verbose "a folder run skips README and RED-GREEN notes" \
  bash "$SHIELD_ROOT/tests/test-run-eval-skips-notes.sh"
echo ""

# --- Summary ---
echo "==========================="
TOTAL=$((PASS + FAIL))
echo "Results: $PASS/$TOTAL passed"
if [ "$FAIL" -gt 0 ]; then
  echo "FAILED: $FAIL test(s) failed"
  exit 1
else
  echo "ALL TESTS PASSED"
  exit 0
fi
