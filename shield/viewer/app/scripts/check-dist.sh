#!/usr/bin/env bash
# Fails if shield/viewer/dist is not what the app's source builds. Writes nothing
# there: it builds into a temporary folder and compares.
set -euo pipefail

app="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dist="$app/../dist"
built="$(mktemp -d "${TMPDIR:-/tmp}/shield-dist.XXXXXX")"
log="$built.log"
trap 'rm -rf "$built" "$log"' EXIT

cd "$app"
if [ ! -d node_modules ]; then
  echo "The viewer's packages are not installed. Run npm ci in shield/viewer/app." >&2
  exit 1
fi
# NODE_ENV from outside would build React's development version.
if ! NODE_ENV=production npm run build -- --outDir "$built" --emptyOutDir >"$log" 2>&1; then
  cat "$log" >&2
  echo "The viewer does not build." >&2
  exit 1
fi

list() { (cd "$1" && find . -type f | sed 's|^\./||' | LC_ALL=C sort); }

changes="$(
  if [ -d "$dist" ]; then
    LC_ALL=C comm -13 <(list "$dist") <(list "$built") | sed 's/^/  added:   /'
    LC_ALL=C comm -23 <(list "$dist") <(list "$built") | sed 's/^/  removed: /'
    LC_ALL=C comm -12 <(list "$dist") <(list "$built") | while IFS= read -r file; do
      cmp -s "$dist/$file" "$built/$file" || echo "  changed: $file"
    done
  else
    echo "  the folder is missing"
  fi
)"
# Users get only what is in git. A hook's GIT_DIR would hide which folder is meant.
if [ -d "$dist" ]; then
  not_added="$(env -u GIT_DIR -u GIT_WORK_TREE git -C "$dist" ls-files --others 2>/dev/null | sed 's/^/  not added to git: /' || true)"
  [ -z "$not_added" ] || changes="${changes:+$changes
}$not_added"
fi

if [ -n "$changes" ]; then
  echo "shield/viewer/dist is out of date. Run npm run build in shield/viewer/app." >&2
  echo "$changes" >&2
  exit 1
fi
echo "shield/viewer/dist is up to date."
