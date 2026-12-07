#!/usr/bin/env bash
# Headless Claude Code with this checkout added via --plugin-dir (the user's own config and plugins load too):
# does the skill register, trigger, and yield a page verify.mjs accepts?
# Usage: skill-e2e.sh EVIDENCE_DIR [prompt]
set -u
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
OUT="${1:?usage: skill-e2e.sh EVIDENCE_DIR [prompt]}"
PROMPT="${2:-Create page.html in the current directory: a settings card (a heading, a checkbox labeled Dark mode, a Save button) drawn into a 2D canvas with HTML-in-Canvas and rotated 5 degrees. Verify it before finishing.}"
mkdir -p "$OUT" && OUT="$(cd "$OUT" && pwd)"
TIMEOUT=$(command -v timeout || command -v gtimeout) || { echo "timeout/gtimeout not found; brew install coreutils" >&2; exit 2; }
WORK="$(mktemp -d "${TMPDIR:-/tmp}/hic-e2e-XXXXXX")"
echo "workdir $WORK"
# The prompt goes through stdin: --allowedTools is variadic and would swallow a trailing argument.
(cd "$WORK" && printf '%s' "$PROMPT" | "$TIMEOUT" 900 claude -p --plugin-dir "$ROOT" --output-format stream-json --verbose \
  --allowedTools "Skill" "Read" "Write" "Edit" "Bash(node:*)" "Bash(ls:*)" > "$OUT/transcript.jsonl" 2> "$OUT/stderr.txt")
echo "claude exit $?"
python3 -I - "$OUT/transcript.jsonl" <<'PY'
import json, sys
registered = invoked = False
for line in open(sys.argv[1]):
    try: d = json.loads(line)
    except ValueError: continue
    if d.get("subtype") == "init":
        registered = "html-in-canvas:html-in-canvas" in d.get("skills", [])
    for c in (d.get("message") or {}).get("content", []) if d.get("type") == "assistant" else []:
        if c.get("type") == "tool_use" and c.get("name") == "Skill" and "html-in-canvas" in json.dumps(c.get("input")):
            invoked = True
print("skill registered:", registered); print("skill invoked:", invoked)
sys.exit(0 if registered and invoked else 1)
PY
skill_ok=$?
cp "$WORK"/*.html "$OUT/" 2>/dev/null
V="$ROOT/skills/html-in-canvas/scripts/verify.mjs"
page_ok=1
if [ -f "$WORK/page.html" ]; then
  node "$V" "$WORK/page.html" --out "$OUT" > "$OUT/verify-native.json" && \
  node "$V" "$WORK/page.html" --out "$OUT" --dpr 2 > "$OUT/verify-dpr2.json" && \
  node "$V" "$WORK/page.html" --out "$OUT" --unsupported > "$OUT/verify-unsupported.json" && page_ok=0
fi
echo "page verified: $([ $page_ok = 0 ] && echo yes || echo no)"
if command -v trash >/dev/null; then trash "$WORK"; else rm -rf "${WORK:?}"; fi
[ $skill_ok = 0 ] && [ $page_ok = 0 ]
