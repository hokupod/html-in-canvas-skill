#!/usr/bin/env bash
# Checker regression: every example passes in 3 modes, every fixture fails for its own reason.
# Usage: check-all.sh EVIDENCE_DIR
# Env: HIC_REQUIRE_NATIVE=1 fails an example that took its fallback path natively.
#      HIC_CHROME_FLAGS adds Chrome flags (e.g. to enable WebGPU on Linux).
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
      if [ "$mode" != "--unsupported" ] && grep -q '"fellBack": true' "$OUT/$tag.json"; then
        if [ "${HIC_REQUIRE_NATIVE:-0}" = 1 ]; then
          echo "FAIL  example $ex $mode fell back; HIC_REQUIRE_NATIVE=1 requires the native API"; fail=1
        else
          echo "pass  example $ex $mode (fell back: the native API was NOT exercised on this machine)"
        fi
      else
        echo "pass  example $ex $mode"
      fi
    else
      echo "FAIL  example $ex $mode (see $OUT/$tag.json)"; fail=1
    fi
  done
done

expect_reject() { # fixture, mode, problem substring
  local tag="fixture-$1"
  node "$V" "$HERE/fixtures/$1.html" $2 --out "$OUT/$tag" > "$OUT/$tag.json" 2>&1
  local rc=$?
  if [ "$2" != "--unsupported" ] && grep -q '"fellBack": true' "$OUT/$tag.json"; then
    echo "FAIL  fixture $1 not tested: the page fell back because this Chrome lacks the native API (see doctor)"; fail=1
  elif [ $rc = 0 ]; then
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
expect_reject misplaced   "--dpr 1"       "outside any <canvas"
exit $fail
