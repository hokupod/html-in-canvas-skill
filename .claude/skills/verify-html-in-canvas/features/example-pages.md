# Example pages

The three example pages draw live DOM into 2D, WebGL2, and WebGPU canvases. Controls inside them stay clickable and typable, and a browser without the API gets plain DOM.

## Sub-features

- `ex-2d-rotate`: clicking the button inside the rotated 2D card increments its label and rotates the card further.
- `ex-webgl-input`: the text input inside the shader-tinted WebGL panel takes focus and typed text.
- `ex-webgpu-button`: the button inside the WebGPU badge is hit-testable and focusable.
- `ex-fallback`: with the API removed, each page shows its DOM outside any canvas.

## How to get to it (user POV)

- Open `skills/html-in-canvas/examples/2d.html`, `webgl.html`, or `webgpu.html` in Chrome 157+.
- An agent following the skill opens the same files as starting templates.

## Driving it with drive.mjs

Preconditions:

- Doctor passes. `$RUN`, `$H`, and `$E` are set.

- **2D rotate.** Click the button twice. Run `node $H/drive.mjs $E/2d.html --out $RUN/ex-2d --dpr 2 -- shot before click '#count' click '#count' expect 'document.getElementById("count").textContent === "Clicked 2 times"' expect 'Math.abs(document.getElementById("stage").getElementTransform(document.getElementById("card")).b) > 0.2' shot after`. Both clicks report `hitsTarget: true`, and `after.png` shows the card rotated.
- **WebGL input.** Click the input, select all, and type. Run `node $H/drive.mjs $E/webgl.html --out $RUN/ex-webgl -- click '#name' expect 'document.activeElement.id === "name"' key End type ' works' expect 'document.getElementById("name").value === "canvas works"' shot typed`. `typed.png` shows `canvas works` inside the blue panel.
- **WebGPU button.** Click the button. Run `node $H/drive.mjs $E/webgpu.html --out $RUN/ex-webgpu -- click '#badge button' expect 'document.activeElement.tagName === "BUTTON"' shot clicked`. The click reports `hitsTarget: true`.
- **Fallback.** Run each step above again with `--unsupported` and a different `--out`. The same `expect`s hold, and the screenshot shows plain DOM with no canvas.
- **Proof.** `drive.json` has `"ok": true` in every `--out` dir.

## Gotchas

- `type` inserts at the caret. Clicking an input puts the caret where the click landed, so press `End` first.
- WebGL repaints every frame. Two screenshots differ even with no input, so don't diff them.
- WebGPU in headless Chrome uses SwiftShader through `--enable-unsafe-swiftshader`, which the helpers pass. Real-GPU behavior is unverified here.
- `--unsupported` removes the APIs before page scripts run. It doesn't emulate Firefox or Safari layout.
