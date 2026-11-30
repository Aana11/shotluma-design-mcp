# Troubleshooting

Start with the built-in diagnosis. It is read-only and checks Node, the browser, a render/export self-test and fonts:

```bash
npx -y shotluma-design-mcp@0.3.0 doctor
```

Please include its output when you [open an issue](https://github.com/Aana11/shotluma-design-mcp/issues).

| Symptom | Fix |
|---|---|
| ShotLuma tools do not appear | Start a new session after installing. In Codex the very first conversation can start before the engine has downloaded. Check `node --version` (≥ 20.10), then ask the assistant to run the `shotluma-setup` skill |
| Server *timed out* on first start | Run `npx -y shotluma-design-mcp@0.3.0 setup` once, then reconnect (`/mcp` in Claude Code, new session elsewhere). Raise the client's startup timeout if it has one (Codex `startup_timeout_sec`, ZCode `timeoutMs`, OpenCode `timeout.startup`) |
| `spawn npx ENOENT` / `EINVAL` (Windows) | Use `"command": "cmd", "args": ["/c", "npx", "-y", "shotluma-design-mcp@0.3.0", "serve"]` |
| Every tool appears twice | The plugin and a manual MCP entry are both installed. Remove one |
| `BROWSER_NOT_FOUND` | Run `setup` (downloads Chromium), install Chrome or Edge, or set `SHOTLUMA_BROWSER_PATH` |
| Linux: the browser fails to start | `sudo npx playwright-core install-deps chromium` installs the system libraries Chromium needs |
| `PATH_NOT_ALLOWED` | Put the files in `Documents/ShotLuma` or the current project, or run `npx -y shotluma-design-mcp@0.3.0 allow "<folder>"`, then start a new session |
| Chinese/Japanese/Korean text shows boxes or another font | Install a CJK font, or import one into the project with `purpose: "font"`. `inspect_design` reports fallbacks |
| `EXPORT_BLOCKED … cut by the canvas edge` | A screenshot runs off the canvas. Move or shrink it, or, if the user wants that, record a `crop` grant |
| `EXPORT_BLOCKED … protected pixels differ` | Something is drawn over a screenshot, often a neighbour's shadow. Reduce the blur or add space |
| `ROUNDED_DISPLAY_CAPPED` warning | Real device corners need the user's `cornerRadius` grant on protected screenshots. Use `preserve` if nothing should be cut |
| `SCHEMA_TOO_NEW` | The project was saved by a newer engine. Update the plugin or the pinned version |
| DeepSeek Harness: no `mcp__shotluma__*` tools | Check the entry with `dsh --profile <profile> --dump-config`. A failed start is logged, and the harness keeps running without the tools |

Error codes and every tool parameter: [REFERENCE.md](REFERENCE.md). Client configs: [INSTALL-CLIENTS.md](INSTALL-CLIENTS.md).

## Files and privacy

- ShotLuma reads and writes **only** in allowed folders: the folder your client works in, `Documents/ShotLuma`, folders granted with `allow`, and roots the client announces. Links that point outside are refused.
- Imported files are **copied** into the project. The originals are never modified.
- The engine opens no network port and sends nothing anywhere. Only npm (engine download) and `setup` (Chromium download) use the network.
- Your assistant's AI model may be remote. ShotLuma returns no image content unless asked, and a full, unmasked preview only with the user's explicit consent.
- Updates and uninstalls never delete projects, exports or settings. Locations are in [REFERENCE.md](REFERENCE.md#file-locations).
