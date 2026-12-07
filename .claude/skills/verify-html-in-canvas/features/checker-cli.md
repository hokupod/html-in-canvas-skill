# Checker CLI

`skills/html-in-canvas/scripts/verify.mjs` is what an agent runs on the pages it writes. It must pass correct pages and reject the common mistakes with a problem message the agent can act on.

## Sub-features

- `chk-pass`: examples pass natively, at DPR 2, and with `--unsupported`. A native run that fell back is flagged as not exercised.
- `chk-hit`: a WebGL page without `updateElementGeometry`, or a control covered by an overlay, is rejected.
- `chk-legacy`: `layoutsubtree`, `ctx.drawElement`, `texElementImage2D`, and `copyElementImageToTexture` are rejected.
- `chk-fallback`: a page that keeps the canvas without the API is rejected.
- `chk-misplaced`: a `[drawable]` outside the canvas, on a page whose drawable canvas is live, is rejected.
- `chk-blank`: a canvas that renders nothing is rejected ("canvas looks blank"). A GL error or WebGPU validation error behind it is reported separately as "API call failed".

## How to get to it (user POV)

- `node skills/html-in-canvas/scripts/verify.mjs <page> --out <dir> [--dpr 2] [--unsupported] [--wait MS] [--headed] [--chrome PATH]`. The plugin's SKILL.md Verify section shows the agent `--out`, `--dpr 2`, and `--unsupported`; the rest are in the usage line of verify.mjs. `CHROME_PATH` and `HIC_CHROME_FLAGS` are read from the environment.

## Driving it with check-all.sh

Preconditions:

- Doctor passes and `$RUN` is set.

- **Full regression.** Run `.claude/skills/verify-html-in-canvas/scripts/check-all.sh $RUN/check-all`. It prints 9 `pass  example` lines and 5 `pass  fixture` lines, then exits 0.
- **Native required.** Run `HIC_REQUIRE_NATIVE=1 .claude/skills/verify-html-in-canvas/scripts/check-all.sh $RUN/native`. On a machine with all three APIs it prints the same 14 `pass` lines with no "fell back" note and exits 0.
- **Single mode.** Run `node skills/html-in-canvas/scripts/verify.mjs .claude/skills/verify-html-in-canvas/fixtures/legacy.html --out $RUN/legacy`. It exits 1, and `problems` names `layoutsubtree` and `ctx.drawElement()`.
- **Proof.** `$RUN/check-all/*.json` holds the verify output for each case, and its subdirectories hold the screenshots.

## Gotchas

- `chk-blank` has no committed fixture yet. It was proven once by hand with a page whose texture was allocated too small. Add a fixture before changing the blank detector.
- The blank check compares the pixels in the canvas region. A canvas that draws only a flat fill counts as blank.
- The fixtures need the native 2D/WebGL API. If one falls back, `check-all.sh` prints a `FAIL ... not tested` line instead of "rejected" and exits 1, with or without `HIC_REQUIRE_NATIVE`. Run doctor.
- The checker doesn't type or click. Pair it with `drive.mjs` for interaction.
- Without `HIC_REQUIRE_NATIVE=1`, a machine lacking only WebGPU (Linux without the flags) still exits 0, with "fell back: the native API was NOT exercised" on the WebGPU lines. Read the lines, not just the exit code. Missing 2D or WebGL instead fails the fixtures as "not tested".
