# HTML-in-Canvas API surface

Source: [WICG explainer](https://github.com/WICG/html-in-canvas). Presence of every name below was checked in Chrome 158 on 2026-12-07. Re-check with `scripts/verify.mjs`, whose `support` field reports what the running Chrome exposes.

## Markup

```html
<canvas content="drawable">      <!-- default is content="fallback" -->
  <div drawable>...</div>        <!-- only [drawable] children can be drawn -->
</canvas>
```

- A `drawable` element gets `isolation: isolate` and becomes a containing block. Direct children are blockified and statically positioned. Drawables can nest.
- Children aren't hit-testable until their geometry is set by a 2D `drawElementImage` or by `updateElementGeometry`.
- Children are in the accessibility tree. Use `inert` or `aria-hidden` to remove decorative copies.

## HTMLCanvasElement

| Member | Notes |
| --- | --- |
| `onpaint` / `paint` event (`CanvasPaintEvent`) | `event.changedElements` lists drawables that changed. Fires child-first. |
| `requestPaint()` | Requests one `paint` on the next frame, like `requestAnimationFrame`. |
| `getElementImageDefaultSize(el)` | `{width, height}` in device pixels, may be fractional. Throws unless the canvas has `content="drawable"`. |
| `updateElementGeometry(el, {canvasTransform, canvasClip, preserveHitTestOrder})` | Sets hit-test and a11y geometry. Needed for WebGL/WebGPU. `canvasTransform` is a `DOMMatrixInit` in CSS px. |
| `clearElementGeometry(el)` | Removes that geometry. |
| `getElementTransform(el)` | `DOMMatrix` in CSS px, element box to canvas. |
| `captureElementImage(el)` | Returns a transferable `ElementImage` (`close()` when done) for an `OffscreenCanvas` in a worker. |
| `onelementgeometryupdate` | `ElementGeometryUpdateEvent.elements`. |

## 2D: `CanvasRenderingContext2D` / `OffscreenCanvasRenderingContext2D`

```
drawElementImage(el, dx, dy [, options])
drawElementImage(el, dx, dy, dw, dh [, options])
drawElementImage(el, sx, sy, sw, sh, dx, dy [, options])
drawElementImage(el, sx, sy, sw, sh, dx, dy, dw, dh [, options])
```

`el` is an `Element` or an `ElementImage`. Coordinates are canvas grid pixels and respect the current transform. `options.preserveElementGeometry` (default false) skips the automatic hit-test update. Throws for an element without `drawable`, one with no snapshot yet (call it inside `paint`), or one under another canvas.

## WebGL / WebGL2

```
texElementSubImage2D(target, level, xoffset, yoffset, el [, {sx, sy, swidth, sheight, width, height}])
```

Only the sub-image form exists, so allocate with `texImage2D(..., null)` first. Errors go to `getError()`, not exceptions.

## WebGPU

```
GPUQueue.drawElementImageToTexture({ source: el, sourceX?, sourceY?, sourceWidth?, sourceHeight? },
                                   { texture, size? })
```

The texture needs `COPY_DST | RENDER_ATTACHMENT` (plus `TEXTURE_BINDING` to sample it). Validation errors arrive on `device`'s `uncapturederror` event.

## Names that do not exist

| Wrong (older drafts / guesses) | Use |
| --- | --- |
| `<canvas layoutsubtree>` | `<canvas content="drawable">` plus `drawable` on children |
| `ctx.drawElement(el, x, y)` | `ctx.drawElementImage(el, x, y)` |
| `gl.texElementImage2D(...)` | `gl.texImage2D(..., null)` then `gl.texElementSubImage2D(...)` |
| `queue.copyElementImageToTexture(...)` | `queue.drawElementImageToTexture(...)` |

## Not yet specified

Precise hit testing for non-affine shader effects (`setHitTestHandler`, [WICG/html-in-canvas#148](https://github.com/WICG/html-in-canvas/issues/148)) is a proposal only. Don't call it.
