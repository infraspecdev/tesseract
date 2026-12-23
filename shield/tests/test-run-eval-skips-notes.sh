#!/usr/bin/env bash
# run-eval.sh on a folder must run its evals only, not README.md or RED-GREEN notes.
# Uses a copy of the runner and a stand-in `claude`, so no model is called.
set -euo pipefail

EVALS_DIR="$(cd "$(dirname "$0")/../evals" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/bin" "$TMP/evals/suite"
cp "$EVALS_DIR/run-eval.sh" "$EVALS_DIR/_parse_eval.py" "$TMP/evals/"
printf '#!/bin/sh\necho hello\n' > "$TMP/bin/claude"
chmod +x "$TMP/bin/claude"
cat > "$TMP/evals/suite/01-hello.md" <<'EVAL'
---
name: 01-hello
skill_under_test: none
scenario: says hello
---

## Setup
```bash
true
```

## Prompt
> Say hello.

## Success criteria

### Structural
- hello

## Pass threshold
1 of 1 structural
EVAL
for note in README RED-GREEN RED-GREEN-PAPERTRAIL; do
  echo "# Notes" > "$TMP/evals/suite/$note.md"
done

output="$(PATH="$TMP/bin:$PATH" bash "$TMP/evals/run-eval.sh" suite 2>&1)" || true
if ! grep -qF "Aggregate: 1/1 evals passed" <<<"$output"; then
  echo "expected only 01-hello to run, got:"
  echo "$output"
  exit 1
fi
