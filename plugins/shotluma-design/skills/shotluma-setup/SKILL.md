---
name: shotluma-setup
description: Use to set up, verify or repair the ShotLuma Design plugin — first run after installing, when shotluma-design MCP tools are missing or fail to start, on BROWSER_NOT_FOUND / BROWSER_LAUNCH_FAILED / PATH_NOT_ALLOWED errors, missing CJK fonts, to grant ShotLuma access to a design folder, or when the user asks which ShotLuma version is running.
---

# ShotLuma setup and troubleshooting

The plugin starts the engine with `npx -y @shotluma/design-mcp@0.2.0 serve` (version pinned to this plugin release). Every command below uses the same pinned package so it matches the running engine. All setup steps are idempotent: running them again is safe and does not re-download anything already present.

Run shell commands through the client's normal command tool so the user sees and approves them. Commands that download (Chromium, about 150 MB once) or change folders must be approved by the user — say what they do first. Never bypass the client sandbox or permission prompts.

## 1. Is the engine reachable?

Call the MCP tool `get_server_info` (add `selfTest: true` for a full render + PNG export check in a temp folder).

- Works and `selfTest.ok` is true → setup is done; report `version`, `browser.source` and `allowedDirectories`.
- Tool missing / server failed to start → continue with step 2.
- `browser.found` is false or the self-test fails → step 3.

## 2. Node.js

Run `node --version`. Node.js **20.10 or newer** is required (it also provides `npx`). If missing or older, ask the user to install the LTS from https://nodejs.org (or their package manager), then restart the client. Do not install Node yourself without the user's approval.

The first start downloads the engine package into the npm cache; on a slow network this can take a minute. Behind a proxy, npm's own proxy settings apply (`npm config get proxy`).

## 3. One-command initialisation

```
npx -y @shotluma/design-mcp@0.2.0 setup
```

It prints JSON with `status` and `steps`:

- `node` – version check.
- `config-directory`, `workspace` – creates the user config folder and the default design workspace (`Documents/ShotLuma`) if missing.
- `browser` – reuses Playwright's Chromium cache or an installed Chrome/Edge/Chromium; downloads Chromium only when none exists (`--no-download` to forbid downloading).
- `render-export-self-test` – creates, renders and exports a tiny project in a temp folder, then deletes it.
- `fonts` – which Latin/CJK system fonts render.

Follow every entry in `nextSteps`. Common fixes:

| Problem | Fix |
|---|---|
| Chromium download blocked | Install Google Chrome or Microsoft Edge, or set `SHOTLUMA_BROWSER_PATH` to a Chrome/Edge/Chromium executable |
| Linux: browser starts but cannot render (missing libraries) | `sudo npx playwright-core install-deps chromium` (needs the user's password; the user runs it) |
| No CJK font (Chinese/Japanese/Korean text falls back) | Install e.g. Noto Sans CJK, or import a font file with `import_assets` purpose `font` |

`npx -y @shotluma/design-mcp@0.2.0 doctor` is the read-only variant (never downloads).

## 4. Folder access

The engine may only read and write inside allowed directories: the client's workspace/roots, the default workspace `Documents/ShotLuma`, and folders the user granted. To grant a folder **the user names**:

```
npx -y @shotluma/design-mcp@0.2.0 allow "<folder>"
```

It is stored in the user config file (survives plugin updates) and applies after the client session restarts. `disallow "<folder>"` revokes, `allowed` lists. Grant specific project folders only — never a whole drive or the home folder.

## 5. Duplicate registrations

If tools appear twice, the user also configured a standalone ShotLuma MCP server (e.g. `shotluma-design` in a client MCP config). Suggest removing the standalone entry and keeping the plugin; do not edit client config files without asking.

## 6. Versions and updates

- `get_server_info` → `version` is the engine actually running; `projectSchemaVersion` is the newest project format it reads.
- Updates come from the plugin marketplace (Codex: `codex plugin marketplace upgrade`; Claude Code: `/plugin marketplace update shotluma` then update the plugin). Projects, exports, granted folders and the Chromium cache are outside the plugin folder and are kept.
- `SCHEMA_TOO_NEW` when opening a project means it was saved by a newer engine: update the plugin rather than editing `design.json`.
