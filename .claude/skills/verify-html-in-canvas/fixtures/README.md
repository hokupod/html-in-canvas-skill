Broken pages that `skills/html-in-canvas/scripts/verify.mjs` must reject. `check-all.sh` lists the problem text each one must produce.

- `no-geom.html`: WebGL example without `updateElementGeometry`.
- `legacy.html`: 2D example rewritten with `layoutsubtree` and `ctx.drawElement`.
- `no-fallback.html`: 2D example with the unsupported-browser fallback removed (run with `--unsupported`).
- `covered.html`: 2D example whose button is covered by an overlay.
- `misplaced.html`: 2D example with an extra `[drawable]` paragraph outside the canvas.
