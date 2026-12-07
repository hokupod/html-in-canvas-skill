#!/usr/bin/env bash
# Read-only: is this machine and checkout able to verify the plugin?
set -u
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
fail=0
ok()  { printf 'ok    %s\n' "$1"; }
bad() { printf 'FAIL  %s\n' "$1"; fail=1; }

TIMEOUT=$(command -v timeout || command -v gtimeout || true)
[ -n "$TIMEOUT" ] && ok "timeout: $(basename "$TIMEOUT")" || bad "timeout/gtimeout not found; brew install coreutils"

node_major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$node_major" -ge 22 ] && ok "node $(node --version) (>=22, global WebSocket)" || bad "node >= 22 required (found ${node_major})"

CHROME="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
[ -x "$CHROME" ] || CHROME="$(command -v google-chrome || true)"
if [ -n "$CHROME" ] && [ -x "$CHROME" ]; then
  ver=$("$CHROME" --version 2>/dev/null | grep -oE '[0-9]+\.[0-9.]+' | head -1)
  [ "${ver%%.*}" -ge 157 ] && ok "chrome $ver (>=157, HTML-in-Canvas without flags)" || bad "chrome >= 157 required (found $ver)"
else
  bad "chrome not found; set CHROME_PATH"
fi

for f in .claude-plugin/plugin.json .claude-plugin/marketplace.json .claude-plugin/icon.png \
         skills/html-in-canvas/SKILL.md skills/html-in-canvas/reference/api.md skills/html-in-canvas/scripts/verify.mjs \
         skills/html-in-canvas/examples/2d.html skills/html-in-canvas/examples/webgl.html skills/html-in-canvas/examples/webgpu.html; do
  [ -f "$ROOT/$f" ] && ok "$f" || bad "missing $f"
done

if command -v claude >/dev/null; then
  v=$(cd "$ROOT" && "${TIMEOUT:-timeout}" 120 claude plugin validate . 2>&1)
  if echo "$v" | grep -q 'Validation passed' && ! echo "$v" | grep -q '⚠'; then ok "claude plugin validate (no warnings)"; else bad "claude plugin validate (failed or warned)"; fi
else
  bad "claude CLI not on PATH"
fi
exit $fail
