#!/usr/bin/env node
// Drive an HTML-in-Canvas page with real CDP input and record evidence.
// Usage: node drive.mjs <file-or-url> --out DIR [--dpr N] [--unsupported] -- <step>...
// Env: CHROME_PATH, HIC_CHROME_FLAGS (extra Chrome flags, as for verify.mjs).
// Steps: click <selector> | type <text> | key <Key> | wait <ms> | expect <js-expr> | shot <name> | aria <name>
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const argv = process.argv.slice(2);
const sep = argv.indexOf("--");
const head = sep < 0 ? argv : argv.slice(0, sep);
const steps = sep < 0 ? [] : argv.slice(sep + 1);
const opt = (n, d) => (head.includes(n) ? head[head.indexOf(n) + 1] : d);
const target = head[0];
if (!target || !head.includes("--out")) {
  console.error("usage: node drive.mjs <file-or-url> --out DIR [--dpr N] [--unsupported] -- <step>...");
  process.exit(2);
}
const url = /^[a-z]+:\/\//i.test(target) ? target : pathToFileURL(resolve(target)).href;
const out = resolve(opt("--out"));
const dpr = opt("--dpr", "1");
const unsupported = head.includes("--unsupported");
const chromePath = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"]
  .find((p) => p && existsSync(p));

// Same API removal as skills/html-in-canvas/scripts/verify.mjs --unsupported.
const REMOVE = `(() => {
  delete CanvasRenderingContext2D.prototype.drawElementImage;
  delete HTMLCanvasElement.prototype.requestPaint;
  delete HTMLCanvasElement.prototype.onpaint;
  if (self.OffscreenCanvasRenderingContext2D) delete OffscreenCanvasRenderingContext2D.prototype.drawElementImage;
  for (const C of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) if (C) delete C.prototype.texElementSubImage2D;
  if (self.GPUQueue) delete GPUQueue.prototype.drawElementImageToTexture;
})();`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "hic-drive-"));
const chrome = spawn(chromePath, [
  `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
  "--headless=new", "--window-size=1280,900", `--force-device-scale-factor=${dpr}`,
  "--enable-unsafe-swiftshader", "--allow-file-access-from-files",
  ...(process.env.HIC_CHROME_FLAGS || "").split(/\s+/).filter(Boolean),
  "about:blank",
], { stdio: "ignore" });

const log = { url, dpr, mode: unsupported ? "unsupported-simulated" : "native", steps: [], exceptions: [] };
let failed = false;
try {
  const pf = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !existsSync(pf); i++) await sleep(100);
  const [port, path] = readFileSync(pf, "utf8").trim().split("\n");
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pend = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    else if (m.method === "Runtime.exceptionThrown") log.exceptions.push(m.params.exceptionDetails.exception?.description);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((r, j) => {
      const i = ++id;
      pend.set(i, (m) => (m.error ? j(new Error(`${method}: ${m.error.message}`)) : r(m.result)));
      ws.send(JSON.stringify({ id: i, method, params, sessionId }));
    });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s("Runtime.enable");
  await s("Page.enable");
  if (unsupported) await s("Page.addScriptToEvaluateOnNewDocument", { source: REMOVE });
  await s("Page.navigate", { url });
  await sleep(1500);
  const ev = async (expr) => {
    const r = await s("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  mkdirSync(out, { recursive: true });

  for (let i = 0; i < steps.length; i += 2) {
    const [cmd, arg] = [steps[i], steps[i + 1]];
    const entry = { cmd, arg };
    try {
      if (cmd === "click") {
        const at = await ev(`(() => { const el = document.querySelector(${JSON.stringify(arg)}); if (!el) return null;
          const b = el.getBoundingClientRect(); const x = b.x + b.width / 2, y = b.y + b.height / 2;
          const hit = document.elementFromPoint(x, y); return { x, y, hitsTarget: !!hit && el.contains(hit) }; })()`);
        if (!at) throw new Error(`no element matches ${arg}`);
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
          await s("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
        await sleep(150);
        entry.result = { ...at, focused: await ev("document.activeElement?.id || document.activeElement?.tagName") };
        if (!at.hitsTarget) throw new Error(`pointer at the center of ${arg} lands on another element`);
      } else if (cmd === "type") {
        await s("Input.insertText", { text: arg });
      } else if (cmd === "key") {
        // Chrome runs editing commands (caret moves, Enter, Backspace) only with a virtual key code.
        const vk = { Backspace: 8, Tab: 9, Enter: 13, Escape: 27, Space: 32, End: 35, Home: 36,
          ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46 }[arg];
        if (vk === undefined) throw new Error(`unsupported key ${arg}; use type for text`);
        const ev = { key: arg, code: arg, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
        await s("Input.dispatchKeyEvent", { type: "rawKeyDown", ...ev });
        await s("Input.dispatchKeyEvent", { type: "keyUp", ...ev });
      } else if (cmd === "wait") {
        await sleep(Number(arg));
      } else if (cmd === "expect") {
        entry.result = await ev(arg);
        if (!entry.result) throw new Error(`expectation is falsy: ${arg}`);
      } else if (cmd === "shot") {
        await sleep(200);
        const { data } = await s("Page.captureScreenshot", { format: "png" });
        entry.result = join(out, `${arg}.png`);
        writeFileSync(entry.result, Buffer.from(data, "base64"));
      } else if (cmd === "aria") {
        const { nodes } = await s("Accessibility.getFullAXTree");
        const lines = nodes.filter((n) => !n.ignored && n.role?.value && !["none", "generic", "InlineTextBox", "StaticText"].includes(n.role.value))
          .map((n) => `${n.role.value} "${n.name?.value ?? ""}"`);
        entry.result = join(out, `${arg}.aria.txt`);
        writeFileSync(entry.result, lines.join("\n") + "\n");
      } else {
        throw new Error(`unknown step ${cmd}`);
      }
    } catch (e) {
      entry.error = e.message;
      failed = true;
    }
    log.steps.push(entry);
    if (entry.error) break;
  }
  if (log.exceptions.length) failed = true;
  ws.close();
} catch (e) {
  log.fatal = e.message;
  failed = true;
} finally {
  chrome.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
log.ok = !failed;
writeFileSync(join(out, "drive.json"), JSON.stringify(log, null, 2));
// bearer:disable javascript_lang_logger_leak
console.log(JSON.stringify(log, null, 2));
process.exit(failed ? 1 : 0);
