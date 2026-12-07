#!/usr/bin/env bash
# Checker regression: every example passes in 3 modes, every fixture fails for its own reason.
# Usage: check-all.sh EVIDENCE_DIR
set -u
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:?usage: check-all.sh EVIDENCE_DIR}"
V="$ROOT/skills/html-in-canvas/scripts/verify.mjs"
mkdir -p "$OUT"
fail=0

for ex in 2d webgl webgpu; do
  for mode in "--dpr 1" "--dpr 2" "--unsupported"; do
    tag="$ex-$(echo "$mode" | tr -d ' -')"
    if node "$V" "$ROOT/skills/html-in-canvas/examples/$ex.html" $mode --out "$OUT/$tag" > "$OUT/$tag.json" 2>&1; then
      echo "pass  example $ex $mode"
    else
      echo "FAIL  example $ex $mode (see $OUT/$tag.json)"; fail=1
    fi
  done
done

expect_reject() { # fixture, mode, problem substring
  local tag="fixture-$1"
  if node "$V" "$HERE/fixtures/$1.html" $2 --out "$OUT/$tag" > "$OUT/$tag.json" 2>&1; then
    echo "FAIL  fixture $1 was accepted"; fail=1
  elif grep -q "$3" "$OUT/$tag.json"; then
    echo "pass  fixture $1 rejected: $3"
  else
    echo "FAIL  fixture $1 rejected for another reason (see $OUT/$tag.json)"; fail=1
  fi
}
expect_reject no-geom     "--dpr 1"       "not hit-testable"
expect_reject legacy      "--dpr 1"       "legacy API in source"
expect_reject no-fallback "--unsupported" "no fallback"
expect_reject covered     "--dpr 1"       "#count"
exit $fail
