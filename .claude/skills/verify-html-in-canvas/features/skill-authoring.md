# Skill-guided authoring

With the plugin loaded, a user asks Claude Code for an HTML-in-Canvas screen. Claude loads the `html-in-canvas` skill, writes a page with the current API and a fallback, and verifies it.

## Sub-features

- `sk-register`: the plugin's skill appears as `html-in-canvas:html-in-canvas`.
- `sk-trigger`: a request invokes the skill. The default prompt names the technology ("HTML-in-Canvas"). The 3D prompt below doesn't, so it is the test that a plain description triggers it.
- `sk-output`: the produced page passes verify.mjs natively, at `--dpr 2`, and with `--unsupported`, the three checks the skill tells the agent to run.

## How to get to it (user POV)

- `/plugin marketplace add hokupod/html-in-canvas-skill`, then `/plugin install html-in-canvas@html-in-canvas`, then ask for a canvas UI.
- Locally: `claude --plugin-dir <repo>`.

## Driving it with skill-e2e.sh

Preconditions:

- Doctor passes, and `claude` is logged in.
- `$RUN` is set. Budget several minutes and one billed session.

- **Default prompt.** Run `.claude/skills/verify-html-in-canvas/scripts/skill-e2e.sh $RUN/skill-e2e`. It prints `skill registered: True`, `skill invoked: True`, and `page verified: yes`, then exits 0.
- **3D prompt.** Run it with a second argument such as `"Create page.html in the current directory: a WebGL2 canvas showing a signup form (name, email, submit) with a wavy shader background. Verify it before finishing."`. It passes under the same three conditions.
- **Proof.** `transcript.jsonl` contains the `Skill` tool_use, `page.html` is copied next to it, and `verify-native.json`, `verify-dpr2.json`, and `verify-unsupported.json` all have `"ok": true`.

## Gotchas

- The prompt must ask for `page.html` in the current directory, or the script can't find the output.
- `--allowedTools` limits Bash to `node` and `ls`. A page that needs a dev server can't be produced in this harness.
- The user's global CLAUDE.md and other plugins load too, so a run reflects this machine, not a clean install. Note that in the report.
- The verify runs stop at the first failure (native, then DPR 2, then unsupported), so later JSON files are missing after a failure.
- The script needs `timeout` or `gtimeout` (GNU coreutils), which stock macOS lacks. Doctor checks for it.
