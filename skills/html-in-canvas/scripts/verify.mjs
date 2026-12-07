#!/usr/bin/env node
// Zero-dependency HTML-in-Canvas checker. Requires Node >= 22 (global WebSocket) and Chrome >= 157.
// Usage: node verify.mjs <file-or-url> [--out DIR] [--wait MS] [--dpr N] [--unsupported] [--headed] [--chrome PATH]
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

const LEGACY = [
  [/\blayoutsubtree\b/i, "layoutsubtree attribute -> use <canvas content=\"drawable\"> and `drawable` on children"],
  [/\.drawElement\s*\(/, "ctx.drawElement() -> ctx.drawElementImage()"],
  [/\btexElementImage2D\b/, "texElementImage2D -> texElementSubImage2D on a pre-allocated texture"],
  [/\bcopyElementImageToTexture\b/, "copyElementImageToTexture -> GPUQueue.drawElementImageToTexture"],
];

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const target = args.find((a, i) => !a.startsWith("--") && !["--out", "--wait", "--chrome", "--dpr"].includes(args[i - 1]));
if (!target) {
  console.error("usage: node verify.mjs <file-or-url> [--out DIR] [--wait MS] [--dpr N] [--unsupported] [--headed] [--chrome PATH]");
  process.exit(2);
}
const isUrl = /^[a-z]+:\/\//i.test(target);
const url = isUrl ? target : pathToFileURL(resolve(target)).href;
const outDir = resolve(opt("--out", "."));
const waitMs = Number(opt("--wait", "1500"));
const unsupported = flag("--unsupported");

function findChrome() {
  const candidates = [
    opt("--chrome"),
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ];
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) throw new Error("Chrome not found. Pass --chrome PATH or set CHROME_PATH.");
  return found;
}

// Runs in the page before any page script. Counts html-in-canvas calls and their errors.
const INSTRUMENT = `(() => {
  const r = (window.__hic = { calls: {}, errors: [], paintEvents: 0 });
  if (${unsupported}) {
    delete CanvasRenderingContext2D.prototype.drawElementImage;
    delete HTMLCanvasElement.prototype.requestPaint;
    delete HTMLCanvasElement.prototype.onpaint;
    if (self.OffscreenCanvasRenderingContext2D) delete OffscreenCanvasRenderingContext2D.prototype.drawElementImage;
    for (const C of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) if (C) delete C.prototype.texElementSubImage2D;
    if (self.GPUQueue) delete GPUQueue.prototype.drawElementImageToTexture;
    return;
  }
  const wrap = (proto, name, label) => {
    if (!proto || typeof proto[name] !== "function") return;
    const orig = proto[name];
    proto[name] = function (...a) {
      r.calls[label] = (r.calls[label] || 0) + 1;
      let out;
      try { out = orig.apply(this, a); }
      catch (e) { r.errors.push(label + ": " + e); throw e; }
      // WebGL reports failures through getError(), never by throwing.
      if (label.startsWith("webgl")) {
        const err = this.getError();
        if (err) r.errors.push(label + ": gl.getError() = 0x" + err.toString(16) + " (texture smaller than the element image? round sizes up)");
      }
      return out;
    };
  };
  // WebGPU validation errors are async; collect them from every device.
  const reqDevice = self.GPUAdapter?.prototype.requestDevice;
  if (reqDevice) GPUAdapter.prototype.requestDevice = async function (...a) {
    const device = await reqDevice.apply(this, a);
    device.addEventListener("uncapturederror", (e) => r.errors.push("webgpu: " + e.error.message));
    return device;
  };
  wrap(self.CanvasRenderingContext2D?.prototype, "drawElementImage", "2d.drawElementImage");
  wrap(self.WebGLRenderingContext?.prototype, "texElementSubImage2D", "webgl.texElementSubImage2D");
  wrap(self.WebGL2RenderingContext?.prototype, "texElementSubImage2D", "webgl2.texElementSubImage2D");
  wrap(self.GPUQueue?.prototype, "drawElementImageToTexture", "gpu.drawElementImageToTexture");
  wrap(self.HTMLCanvasElement?.prototype, "updateElementGeometry", "canvas.updateElementGeometry");
  addEventListener("paint", () => r.paintEvents++, true);
})();`;

const REPORT = `(() => {
  const C2 = self.CanvasRenderingContext2D?.prototype || {};
  const HC = self.HTMLCanvasElement?.prototype || {};
  const canvases = [...document.querySelectorAll("canvas")];
  const drawableCanvases = canvases.filter((c) => c.getAttribute("content") === "drawable");
  // Every interactive control (or the drawable itself if it has none) must receive pointer events at its center.
  const FOCUSABLE = "a[href],button,input,select,textarea,summary,[tabindex],[contenteditable]";
  const name = (el) => el.id ? "#" + el.id : el.tagName.toLowerCase() + (el.name ? "[name=" + el.name + "]" : "");
  const notHitTestable = [...document.querySelectorAll("canvas[content=drawable] [drawable]")]
    .flatMap((d) => { const c = [...d.querySelectorAll(FOCUSABLE)]; return c.length ? c : [d]; })
    .filter((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) return true;
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return !(hit && el.contains(hit));
    })
    .map(name);
  const canvasRects = drawableCanvases.map((c) => {
    const b = c.getBoundingClientRect();
    return { id: c.id ? "#" + c.id : "canvas", x: b.x, y: b.y, width: b.width, height: b.height };
  });
  return {
    canvasRects,
    notHitTestable,
    support: {
      "2d.drawElementImage": "drawElementImage" in C2,
      "canvas.requestPaint": "requestPaint" in HC,
      "canvas.updateElementGeometry": "updateElementGeometry" in HC,
      "webgl.texElementSubImage2D": !!self.WebGLRenderingContext && "texElementSubImage2D" in WebGLRenderingContext.prototype,
      "gpu.drawElementImageToTexture": !!self.GPUQueue && "drawElementImageToTexture" in GPUQueue.prototype,
    },
    drawableCanvases: drawableCanvases.length,
    canvasesWithDrawableChildrenButNoContentAttr: canvases.filter(
      (c) => c.getAttribute("content") !== "drawable" && c.querySelector("[drawable]")).length,
    // The page lifted its drawables out of the canvas (its own fallback path), so the native API
    // was not exercised. Drawables still inside a canvas without content="drawable" are a mistake, not this.
    fellBack: drawableCanvases.length === 0 && !!document.querySelector("[drawable]") && !document.querySelector("canvas [drawable]"),
    // With a live drawable canvas, a [drawable] outside it is misplaced and renders as plain DOM.
    misplacedDrawables: drawableCanvases.length
      ? [...document.querySelectorAll("[drawable]")].filter((el) => !el.parentElement?.closest("canvas")).length
      : 0,
    legacyLayoutsubtreeInDom: document.querySelectorAll("[layoutsubtree]").length,
    ...window.__hic,
  };
})()`;

// Minimal PNG decoder for Chrome screenshots (8-bit RGB/RGBA, non-interlaced).
function decodePng(buf) {
  let pos = 8, width, height, channels;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = { 2: 3, 6: 4 }[data[9]];
      if (data[8] !== 8 || !channels || data[12]) throw new Error("unsupported PNG format");
    } else if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[y * stride + x - channels] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? px[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      px[y * stride + x] = (line[x] + pred) & 255;
    }
  }
  return { width, height, channels, px };
}

// A canvas whose on-screen region is one flat color drew nothing.
function isBlank(img, rect, dpr) {
  const x0 = Math.max(0, Math.floor(rect.x * dpr)), y0 = Math.max(0, Math.floor(rect.y * dpr));
  const x1 = Math.min(img.width, Math.ceil((rect.x + rect.width) * dpr));
  const y1 = Math.min(img.height, Math.ceil((rect.y + rect.height) * dpr));
  const at = (x, y) => img.px.readUIntBE((y * img.width + x) * img.channels, 3);
  const first = at(x0, y0);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (at(x, y) !== first) return false;
  return true;
}

async function main() {
  const profile = mkdtempSync(join(tmpdir(), "hic-verify-"));
  const chromeArgs = [
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,900",
    `--force-device-scale-factor=${opt("--dpr", "1")}`,
    "--enable-unsafe-swiftshader",
    "--allow-file-access-from-files",
    ...(flag("--headed") ? [] : ["--headless=new"]),
    ...(process.env.HIC_CHROME_FLAGS || "").split(/\s+/).filter(Boolean),
    "about:blank",
  ];
  const chrome = spawn(findChrome(), chromeArgs, { stdio: "ignore" });
  const cleanup = () => {
    chrome.kill();
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  };
  try {
    const portFile = join(profile, "DevToolsActivePort");
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 100));
    const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let nextId = 0;
    const pending = new Map();
    const exceptions = [];
    const consoleErrors = [];
    let loaded = null;
    ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
      } else if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails;
        exceptions.push(d.exception?.description || d.text);
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
      } else if (msg.method === "Page.loadEventFired") {
        loaded?.();
      }
    };
    const send = (method, params = {}, sessionId) =>
      new Promise((res, rej) => {
        const id = ++nextId;
        pending.set(id, { res, rej });
        ws.send(JSON.stringify({ id, method, params, sessionId }));
      });

    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId);
    await s("Page.enable");
    await s("Runtime.enable");
    await s("Page.addScriptToEvaluateOnNewDocument", { source: INSTRUMENT });
    const loadedP = new Promise((r) => (loaded = r));
    await s("Page.navigate", { url });
    await Promise.race([loadedP, new Promise((r) => setTimeout(r, 15000))]);
    await new Promise((r) => setTimeout(r, waitMs));

    const { result } = await s("Runtime.evaluate", { expression: REPORT, returnByValue: true });
    const report = result.value;
    mkdirSync(outDir, { recursive: true });
    const shot = await s("Page.captureScreenshot", { format: "png" });
    const screenshot = join(outDir, unsupported ? "screenshot-unsupported.png" : `screenshot-dpr${opt("--dpr", "1")}.png`);
    writeFileSync(screenshot, Buffer.from(shot.data, "base64"));

    const legacySource = isUrl ? [] : LEGACY
      .filter(([re]) => re.test(readFileSync(resolve(target), "utf8")))
      .map(([, hint]) => hint);

    const dpr = Number(opt("--dpr", "1"));
    const img = decodePng(Buffer.from(shot.data, "base64"));
    const blankCanvases = report.canvasRects.filter((r) => r.width && r.height && isBlank(img, r, dpr)).map((r) => r.id);

    const totalCalls = Object.values(report.calls).reduce((a, b) => a + b, 0);
    const problems = [
      ...exceptions.map((e) => `uncaught exception: ${e}`),
      ...consoleErrors.map((e) => `console.error: ${e}`),
      ...report.errors.map((e) => `API call failed: ${e}`),
      ...legacySource.map((h) => `legacy API in source: ${h}`),
      ...(report.legacyLayoutsubtreeInDom ? ["`layoutsubtree` attribute in DOM (legacy, ignored)"] : []),
      ...(unsupported && report.drawableCanvases ? ["<canvas content=\"drawable\"> still in DOM without support: its children are invisible (no fallback)"] : []),
      ...(report.canvasesWithDrawableChildrenButNoContentAttr ? ["canvas has [drawable] children but no content=\"drawable\""] : []),
      ...(report.misplacedDrawables ? [`${report.misplacedDrawables} [drawable] element(s) outside any <canvas content="drawable">`] : []),
      ...(!unsupported && report.notHitTestable.length ? [`control not hit-testable at its center (missing updateElementGeometry, misplaced, or covered): ${report.notHitTestable.join(", ")}`] : []),
      ...(!unsupported && blankCanvases.length ? [`canvas looks blank in the screenshot: ${blankCanvases.join(", ")}`] : []),
      ...(!unsupported && report.drawableCanvases && totalCalls === 0 ? ["no drawElementImage/texElementSubImage2D/drawElementImageToTexture call happened"] : []),
    ];
    const out = { url, blankCanvases, mode: unsupported ? "unsupported-simulated" : "native", screenshot, exceptions, consoleErrors, ...report, problems, ok: problems.length === 0 };
    // bearer:disable javascript_lang_logger_leak
    console.log(JSON.stringify(out, null, 2));
    ws.close();
    cleanup();
    process.exit(out.ok ? 0 : 1);
  } catch (e) {
    cleanup();
    throw e;
  }
}

main().catch((e) => {
  // bearer:disable javascript_lang_logger_leak
  console.error(e.stack || String(e));
  process.exit(2);
});
