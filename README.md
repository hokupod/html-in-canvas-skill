# html-in-canvas skill

A Claude Code plugin that teaches Claude to build UI with [HTML-in-Canvas](https://github.com/WICG/html-in-canvas): live DOM drawn into 2D, WebGL, and WebGPU canvases, with a fallback for browsers that lack it.

## Install

```
/plugin marketplace add hokupod/html-in-canvas-skill
/plugin install html-in-canvas@html-in-canvas
```

## Contents

- `skills/html-in-canvas/SKILL.md`: rules Claude follows.
- `skills/html-in-canvas/reference/api.md`: current API surface and the legacy names to avoid.
- `skills/html-in-canvas/examples/`: verified 2D, WebGL2, and WebGPU pages.
- `skills/html-in-canvas/scripts/verify.mjs`: headless Chrome checker. Needs Node 22+ and Chrome 157+, installs nothing.

## Check the examples

```bash
for f in skills/html-in-canvas/examples/*.html; do
  node skills/html-in-canvas/scripts/verify.mjs "$f" --out /tmp/hic --dpr 2 &&
  node skills/html-in-canvas/scripts/verify.mjs "$f" --out /tmp/hic --unsupported
done
```

## Contributing

Commits and pushes run a privacy and secrets gate through [lefthook](https://lefthook.dev/) and [Bearer](https://github.com/Bearer/bearer):

```bash
brew install lefthook bearer/tap/bearer
lefthook install
```

`tools/privacy/check.py` scans the staged blobs on commit and every pushed tree and commit on push. Bearer runs its SAST and secrets rules; the script adds checks for literal e-mail addresses, home and temp paths, and commit author/committer e-mails, which must be GitHub noreply addresses. Bearer downloads its rule set on each run, so the hooks need network access.

CI (`.github/workflows/ci.yml`) reruns the same gate over every push to `main` and every pull request range with a checksum-pinned Bearer, and runs the checker regression (`.claude/skills/verify-html-in-canvas/scripts/check-all.sh`) on the runner's Chrome. Hooks can be skipped with `--no-verify`; CI is the gate that holds.
