# Plugin install

Users add the repo as a marketplace and install the plugin. The manifest must validate, and the icon and skill must ship.

## Sub-features

- `pi-validate`: `claude plugin validate .` passes with no warnings.
- `pi-load`: `claude --plugin-dir .` loads the plugin at its manifest version.
- `pi-marketplace`: the public GitHub repo installs as a marketplace plugin.

## How to get to it (user POV)

- `/plugin marketplace add hokupod/html-in-canvas-skill` and `/plugin install html-in-canvas@html-in-canvas`. This installs what is pushed to `main`, not the local checkout.

## Driving it with the claude CLI

Preconditions:

- `claude` is on PATH.

- **Validate.** Run `claude plugin validate .`. It prints `✔ Validation passed` and no `⚠` lines.
- **Load.** Run `claude -p --plugin-dir . --output-format stream-json --verbose "Reply with just: ok" > $RUN/load.jsonl`. The `init` event's `plugins` contains `html-in-canvas` with the version from `.claude-plugin/plugin.json`, and `skills` contains `html-in-canvas:html-in-canvas`.
- **Marketplace.** In a throwaway config, run `export CLAUDE_CONFIG_DIR=$(mktemp -d)`, then `claude plugin marketplace add hokupod/html-in-canvas-skill`, `claude plugin install html-in-canvas@html-in-canvas`, and `claude plugin list > $RUN/list.txt`. The list shows `html-in-canvas@html-in-canvas` at the manifest version and enabled. Finish with `trash "$CLAUDE_CONFIG_DIR"; unset CLAUDE_CONFIG_DIR`.
- **Proof.** Save the validate output, `load.jsonl`, and `list.txt` under `$RUN`.

## Gotchas

- `--plugin-dir` proves the local checkout loads. Only the marketplace step proves what users get from `main`, so unpushed changes pass `pi-load` and still miss `pi-marketplace`.
- Never run the marketplace commands without the throwaway `CLAUDE_CONFIG_DIR`. They write to the user's real plugin settings.
- CI only checks that the manifests parse as JSON. It runs neither `claude plugin validate` nor a plugin load.
- The plugin directory fixes the listing icon at first submission. Changing `.claude-plugin/icon.png` later doesn't update it.
