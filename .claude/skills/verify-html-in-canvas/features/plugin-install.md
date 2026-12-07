# Plugin install

Users add the repo as a marketplace and install the plugin. The manifest must validate, and the icon and skill must ship.

## Sub-features

- `pi-validate`: `claude plugin validate .` passes with no warnings.
- `pi-load`: `claude --plugin-dir .` loads the plugin at its manifest version.

## How to get to it (user POV)

- `/plugin marketplace add hokupod/html-in-canvas-skill` and `/plugin install html-in-canvas@html-in-canvas`. This needs the repo pushed to GitHub.

## Driving it with the claude CLI

Preconditions:

- `claude` is on PATH.

- **Validate.** Run `claude plugin validate .`. It prints `✔ Validation passed` and no `⚠` lines.
- **Load.** Run `claude -p --plugin-dir . --output-format stream-json --verbose "Reply with just: ok" > $RUN/load.jsonl`. The `init` event's `plugins` contains `html-in-canvas` with the version from `.claude-plugin/plugin.json`, and `skills` contains `html-in-canvas:html-in-canvas`.
- **Proof.** Save the validate output and `load.jsonl` under `$RUN`.

## Gotchas

- `/plugin marketplace add` from GitHub is unverified until the repo is pushed. `--plugin-dir` proves the same files load, not the marketplace fetch.
- The plugin directory fixes the listing icon at first submission. Changing `.claude-plugin/icon.png` later doesn't update it.
