---
name: html-in-canvas
description: Build UI with HTML-in-Canvas, the web platform feature that draws live DOM into a <canvas> via 2D drawElementImage, WebGL texElementSubImage2D, or WebGPU drawElementImageToTexture. Use when the user wants HTML/CSS layout, forms, or text rendered inside a canvas, shader or distortion effects on real DOM, HTML on 3D surfaces, or a page/card exported to PNG through canvas. Also use when code mentions content="drawable", drawElementImage, requestPaint, the paint event, or the legacy names layoutsubtree / drawElement / texElementImage2D.
---

# HTML-in-Canvas

The browser lays out real DOM children of a `<canvas>`, and you draw snapshots of them with canvas APIs. The DOM stays live: focusable, selectable, in the accessibility tree, and hit-testable where you drew it.

Shipped in Chrome 157 with no flag. Firefox and Safari don't support it. Always write the fallback.

## Rules

1. **Use only the current API.** `<canvas content="drawable">`, a `drawable` attribute on each child you draw, `paint` event, `canvas.requestPaint()`, `ctx.drawElementImage()`. Never write `layoutsubtree`, `ctx.drawElement()`, `texElementImage2D`, or `copyElementImageToTexture`. They don't exist. Full surface in [reference/api.md](reference/api.md).
2. **Draw inside `paint`, start with `ctx.reset()`.** The browser fires `paint` when a drawable child changes. Call `canvas.requestPaint()` once at startup and whenever your own state (angle, scroll) changes. For continuous animation, call `requestPaint()` at the end of the `paint` handler, which loops once per frame, and skip it under `prefers-reduced-motion: reduce`. DOM edits made inside `paint` show up only on the next frame.
3. **Feature-detect and lift the DOM out on failure.** Canvas children are never painted in unsupported browsers, so a missing fallback is a blank box.
   ```js
   if (!("drawElementImage" in CanvasRenderingContext2D.prototype)) canvas.replaceWith(...canvas.children);
   ```
   Register app behavior (event handlers, state) before the support check, never only in the supported branch. Effects drawn only in the canvas disappear in the fallback, so give the lifted DOM a CSS look of its own. For WebGL check `"texElementSubImage2D" in WebGL2RenderingContext.prototype`. For WebGPU check `"drawElementImageToTexture" in GPUQueue.prototype` and a non-null adapter.
4. **Size the backing store in device pixels and never `ctx.scale(devicePixelRatio)`.** `drawElementImage` already draws at device resolution, so `dx, dy` are canvas grid pixels. `getElementImageDefaultSize()` returns device pixels too.
5. **2D syncs hit testing by itself. WebGL and WebGPU don't.** After uploading, call `canvas.updateElementGeometry(el, { canvasTransform })`, or clicks land nowhere. `canvasTransform` and `getElementTransform()` use CSS pixels relative to the canvas, not grid pixels. Divide grid offsets by `devicePixelRatio`.
6. **3D uploads.** Round `getElementImageDefaultSize()` up with `Math.ceil`, since it is often fractional. Allocate the texture at that size first, then upload. A too-small texture fails silently with `GL_INVALID_VALUE` and draws nothing. Texture row 0 is the element's top edge.
7. **Hit testing follows affine transforms only.** A shader that warps the element (waves, ripples) leaves the click area on the undistorted rectangle. Keep interactive controls out of non-affine effects, or accept the mismatch only for decorative content.
8. **Cross-origin content is not drawn.** Cross-origin `<img>`/`<iframe>`, `url()` resources, and tainted canvases are omitted from the snapshot. Fetch external images through your own origin when they must appear.

## Patterns

Start from the example that matches the context and keep its fallback and sizing code:

- [examples/2d.html](examples/2d.html): 2D card, rotation, ResizeObserver on `device-pixel-content-box`.
- [examples/webgl.html](examples/webgl.html): WebGL2 textured quad with a fragment shader plus `updateElementGeometry`.
- [examples/webgpu.html](examples/webgpu.html): WebGPU `drawElementImageToTexture` into a sampled texture.

## Verify

Run the checker (`scripts/verify.mjs` next to this file) on every page you write or change, natively, at DPR 2, and with the API removed:

```bash
V=<this skill's directory>/scripts/verify.mjs
node $V page.html --out /tmp/hic
node $V page.html --out /tmp/hic --dpr 2
node $V page.html --out /tmp/hic --unsupported
```

It needs Node 22 or later and a local Chrome 157 or later, and it installs nothing. It exits non-zero and lists `problems` for these failures: uncaught exceptions, API calls that threw or set a GL/WebGPU error, legacy API names, controls inside drawables that aren't hit-testable at their center, canvases blank in the screenshot, and a missing fallback. It doesn't type or click. When a form must work, also drive it with real input. Open the written `screenshot-dpr*.png` and `screenshot-unsupported.png` and look at them before reporting done. A URL works in place of a file for pages served by a dev server.
