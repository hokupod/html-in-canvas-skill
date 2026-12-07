# html-in-canvas verification map

This directory is the maintained source for verifying what users of the html-in-canvas plugin get. Read the index, then use the matching feature file as the recipe.

## Baseline preconditions

- Run from the repo root.
- `.claude/skills/verify-html-in-canvas/scripts/doctor.sh` exits 0.
- `RUN=.verify-artifacts/$(date +%Y%m%d-%H%M%S)` is set, and every helper writes under it.
- Never reuse another run's Chrome or temp dir. The helpers start their own.

## Driving conventions

- `H=.claude/skills/verify-html-in-canvas/scripts` and `E=skills/html-in-canvas/examples`.
- Drive pages through `node $H/drive.mjs`. Select by `id` or a selector scoped under one, never by coordinates.
- Pair every action with an `expect` on the resulting state.
- Run each page natively, at `--dpr 2`, and with `--unsupported`.

## Proof and skip reporting

- UI proof is a `drive.json` whose top-level `ok` is true and whose steps have no `error`, plus screenshots before and after the action.
- Checker proof is the per-mode verify JSON.
- Skill proof is `transcript.jsonl` showing the `Skill` call, plus the verify JSON of the generated page.
- `--unsupported` is a simulation. Never report it as tested in Firefox or Safari.
- Report a skipped feature with the command and the unmet precondition (for example "no claude CLI").

## Features

- [Example pages](./example-pages.md): 2D, WebGL, and WebGPU pages render, take real input, and fall back.
- [Checker CLI](./checker-cli.md): verify.mjs accepts correct pages and rejects each broken fixture.
- [Skill-guided authoring](./skill-authoring.md): the skill registers, triggers, and steers Claude to a passing page.
- [Plugin install](./plugin-install.md): the manifest validates, `--plugin-dir` loads it, and the GitHub marketplace installs it.
