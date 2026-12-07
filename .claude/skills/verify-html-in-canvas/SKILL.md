---
name: verify-html-in-canvas
description: Verify the html-in-canvas Claude Code plugin in this repo end to end. Drives the example pages in headless Chrome with real clicks and typing, regression-tests the verify.mjs checker against broken fixtures, and runs headless Claude with the plugin loaded to prove the skill registers, triggers, and yields a passing page. Use after changing anything under skills/html-in-canvas/ or .claude-plugin/, or before tagging a release.
---

# Verify html-in-canvas

The product is a Claude Code plugin. Users touch three surfaces: the skill an agent loads (`skills/html-in-canvas/SKILL.md` + `reference/api.md`), the checker CLI it runs (`skills/html-in-canvas/scripts/verify.mjs`), and the example pages it copies (`skills/html-in-canvas/examples/*.html`). Feature recipes live in [features/README.md](features/README.md).

All helpers live in `.claude/skills/verify-html-in-canvas/scripts/` and run from the repo root. Nothing is installed: Node 22+ built-ins and a local Chrome only.

## Launch

There is no server. Each helper starts its own headless Chrome with a fresh `mktemp` profile and `--remote-debugging-port=0`, so runs never share a browser and can run in parallel. Pages load from `file://`. Pick one evidence directory per run:

```bash
RUN=.verify-artifacts/$(date +%Y%m%d-%H%M%S)
```

`.verify-artifacts/` is gitignored.

## Doctor

```bash
.claude/skills/verify-html-in-canvas/scripts/doctor.sh
```

Read-only. It checks Node >= 22, Chrome >= 157 (`CHROME_PATH` overrides the path), that the plugin files exist, and that `claude plugin validate .` passes. Exit 0 means the checkout is worth driving. Run it first, and again whenever a helper fails strangely.

## Drive

- **Real input on a page:** `node .claude/skills/verify-html-in-canvas/scripts/drive.mjs <page> --out $RUN/<name> [--dpr 2] [--unsupported] -- <steps>`. Steps come in pairs: `click <selector>` (a real mouse event at the element's on-screen center; it fails if that point lands on another element), `type <text>`, `key <Key>` (Backspace, Tab, Enter, Escape, Space, End, Home, Arrow*, Delete), `wait <ms>`, `expect <js-expr>` (fails if falsy), `shot <name>`, `aria <name>` (accessibility tree dump). `CHROME_PATH` and `HIC_CHROME_FLAGS` apply as for the checker. Select by `id`, or by a selector scoped under one (`#badge button`). The examples expose `#count`, `#name`, `#card`, `#panel`, `#badge`, `#stage`.
- **Checker regression:** `.claude/skills/verify-html-in-canvas/scripts/check-all.sh $RUN/check-all` runs every example natively, at DPR 2, and in simulated-unsupported mode, and requires each file in `fixtures/` to be rejected for its own reason. A native run whose page took its own fallback (no WebGPU adapter, for example) passes with a "fell back" note, because the native API was not exercised. `HIC_REQUIRE_NATIVE=1` turns that into a failure, and `HIC_CHROME_FLAGS` adds Chrome flags. A fixture that falls back always fails as "not tested", because it could not exercise the checker. CI sets both and enables SwiftShader WebGPU on Linux (`.github/workflows/ci.yml`).
- **Skill through Claude:** `.claude/skills/verify-html-in-canvas/scripts/skill-e2e.sh $RUN/skill-e2e ["prompt"]` runs `claude -p --plugin-dir .` in an empty temp dir. Your own Claude config and plugins load too. It passes only if the init event lists `html-in-canvas:html-in-canvas`, the transcript shows a `Skill` call for it, and the produced `page.html` passes `verify.mjs` natively, at DPR 2, and with `--unsupported`. Each check runs only if the previous one passed. This bills a real Claude session and takes several minutes. Run it when SKILL.md, reference/api.md, or plugin.json changed.

## Evidence

Every helper writes into the directory you pass: screenshots (`*.png`), accessibility dumps (`*.aria.txt`), `drive.json` with every step and its result, the verify JSON per mode, and for skill-e2e the full `transcript.jsonl` plus the generated page.

- A proof is real input followed by observed state. For example, `click '#count'` followed by `expect` on the button text and on `getElementTransform`, with screenshots before and after. A screenshot alone proves nothing about interaction.
- `--unsupported` deletes the APIs before page scripts run. It simulates Firefox/Safari for feature detection only. It doesn't prove rendering in those engines.
- Open the screenshots and look at them. verify.mjs flags blank canvases, but not a wrong-looking one.

## Cleanup

The helpers kill the Chrome they spawned and delete its profile, even on failure. `skill-e2e.sh` copies the generated page into the evidence dir, then moves its temp workdir to the trash (`rm -rf` if `trash` is missing). Evidence in `$RUN` is never removed by any helper. Delete old runs by hand with `trash .verify-artifacts/<run>`.

## Helpers

| Script | Purpose |
| --- | --- |
| `scripts/doctor.sh` | Preflight, read-only. |
| `scripts/drive.mjs` | Real-input CDP driver for one page. |
| `scripts/check-all.sh` | Examples x 3 modes, plus fixtures that must fail. |
| `scripts/skill-e2e.sh` | Headless Claude with the plugin, then verify its output. |
| `fixtures/*.html` | Broken pages; see `fixtures/README.md`. |
