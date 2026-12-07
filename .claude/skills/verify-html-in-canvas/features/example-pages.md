# Example pages

The three example pages draw live DOM into 2D, WebGL2, and WebGPU canvases. Controls inside them stay clickable and typable, and a browser without the API gets plain DOM.

## Sub-features

- `ex-2d-rotate`: clicking the button inside the rotated 2D card increments its label and rotates the card further.
- `ex-webgl-input`: the text input inside the shader-tinted WebGL panel takes focus and typed text.
- `ex-webgpu-button`: the badge is drawn through WebGPU (the canvas is still there), and its button is hit-testable and focusable.
- `ex-fallback`: with the API removed, each page shows its DOM outside any canvas.

## How to get to it (user POV)

- Open `skills/html-in-canvas/examples/2d.html`, `webgl.html`, or `webgpu.html` in Chrome 157+.
- An agent following the skill opens the same files as starting templates.

## Driving it with drive.mjs

Preconditions:

- Doctor passes. `$RUN`, `$H`, and `$E` are set.

- **2D rotate.** Click the button twice. Run `node $H/drive.mjs $E/2d.html --out $RUN/ex-2d --dpr 2 -- shot before click '#count' click '#count' expect 'document.getElementById("count").textContent === "Clicked 2 times"' expect 'Math.abs(document.getElementById("stage").getElementTransform(document.getElementById("card")).b) > 0.2' shot after`. Both clicks report `hitsTarget: true`, and `after.png` shows the card rotated.
- **WebGL input.** Click the input, move the caret to the end, and type. Run `node $H/drive.mjs $E/webgl.html --out $RUN/ex-webgl -- click '#name' expect 'document.activeElement.id === "name"' key End expect 'document.getElementById("name").selectionStart === 6' type ' works' expect 'document.getElementById("name").value === "canvas works"' shot typed`. `typed.png` shows `canvas works` inside the blue panel.
- **WebGPU button.** Confirm the page did not fall back, then click the button. Run `node $H/drive.mjs $E/webgpu.html --out $RUN/ex-webgpu -- expect '!!document.getElementById("stage")' click '#badge button' expect 'document.activeElement.tagName === "BUTTON"' shot clicked`. The click reports `hitsTarget: true`.
- **Fallback.** Run each recipe again with `--unsupported` and a different `--out`. Drop the native-only expects (the 2D `getElementTransform` and the WebGPU `#stage` check) and add `expect '!document.querySelector("canvas")'`. The remaining expects hold, and the screenshot shows plain DOM with no canvas.
- **Proof.** `drive.json` has `"ok": true` in every `--out` dir.

## Gotchas

- `type` inserts at the caret. Clicking an input puts the caret where the click landed, so press `End` first. `key` accepts only the editing keys listed in SKILL.md, because Chrome ignores caret keys sent without a virtual key code.
- WebGL repaints every frame. Two screenshots differ even with no input, so don't diff them.
- WebGPU in headless Chrome uses SwiftShader through `--enable-unsafe-swiftshader`, which the helpers pass. On Linux, prefix the commands with the `HIC_CHROME_FLAGS="..."` value from `.github/workflows/ci.yml`, which drive.mjs reads. Without it there is no adapter, the page falls back, and only the `#stage` expect notices. Real-GPU behavior is unverified here.
- `--unsupported` removes the APIs before page scripts run. It doesn't emulate Firefox or Safari layout.
