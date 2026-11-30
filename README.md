# ShotLuma Design

[中文说明](README.zh-CN.md)

**ShotLuma Design turns your screenshots into finished design images, on your own computer.** Ask your AI assistant for App Store screenshots, a product intro, a social post or a device mockup. The assistant makes the design decisions; ShotLuma composes, renders, checks and exports exact-size PNG/ZIP files plus a re-editable project.

- **Your screenshots stay original.** Every pixel, word and UI element is kept: no redrawing, no AI re-generation, no stretching, no cropping. The engine verifies this pixel by pixel before export.
- **Local.** Rendering happens in a headless browser on your machine. No account, no API key, no cloud service, no telemetry.
- **Editable.** Every design is a plain folder (`design.json` + assets) that you can reopen, change and export again.
- **Any style.** There is no built-in brand or theme. The look comes from your request, your brand file and your product.

It works as a **Codex plugin**, a **Claude Code plugin**, or a **standalone MCP server** for any MCP client.

![Showcase](docs/showcase-sheet.png)

> Independent derivative of [Shotluma](https://github.com/realZachi/shotluma) (MIT). Not an official Shotluma product. See [NOTICE](NOTICE).

---

## Install

You need **[Node.js](https://nodejs.org) 20.10 or newer**. Everything else is set up automatically: the plugin downloads its engine on first use, and finds or downloads a browser.

### Codex

```bash
codex plugin marketplace add Aana11/shotluma-design-mcp --ref stable
```

Then open the plugin directory in Codex, choose the **ShotLuma** marketplace and install **ShotLuma Design**, or install it from the terminal:

```bash
codex plugin add shotluma-design@shotluma
```

Start a new conversation and say *"Set up ShotLuma Design and run a test render"*.

### Claude Code

In Claude Code:

```
/plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable
/plugin install shotluma-design@shotluma
```

Or in a terminal:

```bash
claude plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable
claude plugin install shotluma-design@shotluma
```

Restart Claude Code or start a new session, then ask *"Set up ShotLuma Design and run a test render"*.

`#stable` (Claude Code) and `--ref stable` (Codex) follow tested releases only. Use `beta` for pre-releases, or a tag such as `v0.2.0` to stay on one version.

### First run

The first start downloads the engine package (about 30 MB) into the npm cache. This normally takes 10 to 30 seconds and happens once per version. The bundled **shotluma-setup** skill then:

1. checks Node.js;
2. reuses an installed Chrome, Edge or Chromium, or downloads Chromium once (about 150 MB, shared by all versions);
3. creates your design workspace `Documents/ShotLuma`;
4. renders and exports a small test image;
5. checks fonts, including Chinese, Japanese and Korean.

You approve each download or command in your assistant as usual. You can also run it yourself:

```bash
npx -y shotluma-design-mcp@0.2.0 setup
```

If the assistant reports that the ShotLuma server *timed out* on the very first start (slow network), run the command above once, then reconnect: `/mcp` in Claude Code, or start a new Codex session.

**Codex: the first conversation after installing may not see the ShotLuma tools.** Codex starts the engine in the background, and the first start downloads it (10 to 30 seconds); a reply written before that finishes says the tools are unavailable. Start a new conversation once, or run the setup command above first. Later starts take about 2 seconds.

### Use it

> Use the three screenshots in `Documents/ShotLuma/shots` to make three 1290×2796 App Store images with a calm, minimal style. Keep the screenshots exactly as they are. Show me the layout first, then export PNGs.

ShotLuma can read and write in the current project folder, in `Documents/ShotLuma`, and in folders you allow. To allow another folder:

```bash
npx -y shotluma-design-mcp@0.2.0 allow "D:\Designs\Spring campaign"
```

## Update

| Client | Command |
|---|---|
| Codex | `codex plugin marketplace upgrade shotluma`, then update ShotLuma Design in the plugin directory if Codex offers it |
| Claude Code | `/plugin marketplace update shotluma`, then `/plugin update shotluma-design@shotluma` (or `claude plugin update shotluma-design@shotluma`), then restart |

An update switches the plugin to a new pinned engine version. It never touches your projects, exports, allowed folders or the browser cache, and the browser is not downloaded again. Ask *"which ShotLuma version is running?"* to check (`get_server_info`).

**Roll back or pin a version:** remove the marketplace and add it again with a tag, for example `--ref v0.2.0` in Codex or `…shotluma-design-mcp.git#v0.2.0` in Claude Code. A project saved by a newer engine shows `SCHEMA_TOO_NEW` in an older one; update the plugin rather than editing `design.json`.

## Uninstall

| Client | Command |
|---|---|
| Codex | Uninstall ShotLuma Design in the plugin directory, or `codex plugin remove shotluma-design@shotluma`, then `codex plugin marketplace remove shotluma` |
| Claude Code | `/plugin uninstall shotluma-design@shotluma` (or `claude plugin uninstall …`), then `/plugin marketplace remove shotluma` |

Uninstalling removes the plugin and its tools. It does **not** delete your projects, exports, imported screenshots or `Documents/ShotLuma`. To remove everything else as well, delete the user config folder (see [file locations](docs/REFERENCE.md#file-locations)) and, if no other tool uses it, the `ms-playwright` browser cache. If you reinstall later, your existing projects open as before.

## Requirements

| | |
|---|---|
| Node.js | 20.10 or newer (`node --version`) |
| Browser | Installed Chrome / Edge / Chromium, or Chromium downloaded by setup |
| OS | Windows, macOS, Linux (x64 and arm64 where Node, sharp and Chromium are available). See [compatibility](#compatibility) |
| Disk | ~30 MB engine (npm cache) + ~150 MB Chromium if downloaded |
| Network | Only for the first download of the engine and Chromium. Afterwards it works offline |
| Fonts | System fonts, or font files you import. CJK text needs a CJK font (for example Microsoft YaHei, PingFang SC or Noto Sans CJK) |

## Standalone MCP server (any client)

The engine is on npm as [`shotluma-design-mcp`](https://www.npmjs.com/package/shotluma-design-mcp) and speaks MCP over stdio:

```json
{
  "mcpServers": {
    "shotluma-design": {
      "command": "npx",
      "args": ["-y", "shotluma-design-mcp@0.2.0"]
    }
  }
}
```

- Pin an exact version as shown (recommended), or use `@latest` (stable) or `@beta` (pre-releases).
- Add `"--allow", "/path/to/folder"` to the args to allow folders without `allow`.
- On Windows, clients that cannot start `npx` directly need `"command": "cmd", "args": ["/c", "npx", "-y", "shotluma-design-mcp@0.2.0"]`.
- Codex `config.toml` equivalent: `[mcp_servers.shotluma-design]` with `command = "npx"`, `args = ["-y", "shotluma-design-mcp@0.2.0"]` and `startup_timeout_sec = 180`.
- Do not configure the standalone server and the plugin at the same time, or every tool appears twice.

## Troubleshooting

| Symptom | Fix |
|---|---|
| ShotLuma tools do not appear | Start a new session after installing (in Codex the very first conversation can start before the engine has finished downloading). Check `node --version` (≥ 20.10). Ask the assistant to run the shotluma-setup skill |
| Server *timed out* on first start | Run `npx -y shotluma-design-mcp@0.2.0 setup` once, then reconnect (`/mcp` in Claude Code, new session in Codex) |
| `BROWSER_NOT_FOUND` | Run `setup` (downloads Chromium), or install Chrome/Edge, or set `SHOTLUMA_BROWSER_PATH` |
| Linux: browser fails to start | `sudo npx playwright-core install-deps chromium` installs the system libraries Chromium needs |
| `PATH_NOT_ALLOWED` | Put files in `Documents/ShotLuma` or the current project, or run `allow "<folder>"`, then start a new session |
| Chinese/Japanese/Korean text shows boxes or another font | Install a CJK font, or import one into the project (`purpose: "font"`) |
| Tools appear twice | Remove the standalone `shotluma-design` MCP entry from the client's MCP config and keep the plugin |
| Anything else | `npx -y shotluma-design-mcp@0.2.0 doctor` prints a full diagnosis. Please include its output in [issues](https://github.com/Aana11/shotluma-design-mcp/issues) |

More error codes are covered in the [reference](docs/REFERENCE.md).

## Files and privacy

- ShotLuma reads and writes **only** in allowed folders: the folder your assistant works in, `Documents/ShotLuma`, folders you grant with `allow`, and roots your client announces. It never gets your whole disk or home folder by default, and links pointing outside allowed folders are refused.
- Imported files are **copied** into the project. Your originals are never modified.
- The engine opens no network port and sends nothing anywhere. Network access is used only by npm (engine download) and setup (Chromium download).
- **Your AI model may not be local.** ShotLuma returns no image content unless asked. A full, unmasked preview is returned only with your explicit consent, because the assistant may send images to a remote model.
- Plugin updates and uninstalls never delete your projects, exports or settings. See [file locations](docs/REFERENCE.md#file-locations).

## Versions and compatibility

ShotLuma follows [Semantic Versioning](https://semver.org): **major** = incompatible changes, **minor** = new compatible features, **patch** = fixes, `-beta.N` = pre-release. The plugin, its engine (npm), the marketplace entry and the GitHub Release always share one version. The plugin runs exactly the engine version it was released with, never an implicit "latest".

| Engine | Project format (`schemaVersion`) | Node.js |
|---|---|---|
| 0.1.x – 0.2.x | 1 | ≥ 20.10 |

Newer engines open older projects. Older engines refuse newer projects with `SCHEMA_TOO_NEW` instead of damaging them. See the [CHANGELOG](CHANGELOG.md).

### Compatibility

| Platform | Status |
|---|---|
| Windows 11 x64, Node 24, Codex CLI 0.167 | Verified with the published 0.2.0: marketplace from GitHub `stable`, plugin install, MCP tools, render and PNG export (see [test report](docs/TEST_REPORT.md)) |
| Windows 11 x64, Node 24, Claude Code 2.1 | Verified: install from GitHub `stable` with the published 0.2.0; install, update, uninstall and reinstall, MCP, render and export in a local release rehearsal |
| Linux x64 (Node 20, 22), macOS arm64, Windows x64 (CI) | Covered by the CI matrix: unit, rendering fidelity, MCP stdio, clean install of the npm tarball with PNG export. Not manually verified |
| macOS x64, Linux arm64 | Expected to work (Node, sharp and Chromium support them); not tested |

## For developers

- [Reference](docs/REFERENCE.md): tools, project format, protection model, CLI, configuration, file locations
- [Development and release process](docs/RELEASING.md): build, test, versioning, publishing, rollback
- [Test report](docs/TEST_REPORT.md): what was verified, and how

```bash
git clone https://github.com/Aana11/shotluma-design-mcp.git && cd shotluma-design-mcp
npm ci && npm run build
npx playwright-core install chromium   # skip if Chrome/Edge is installed
npm test && npm run check:version && npm run check:plugin && npm run test:package
```

Repository layout: `src/` engine and MCP server · `plugins/shotluma-design/` the plugin (Codex and Claude Code manifests, `.mcp.json`, skills, icons) · `.agents/plugins/marketplace.json` Codex marketplace · `.claude-plugin/marketplace.json` Claude Code marketplace · `scripts/` version sync, validation, packaging, end-to-end test · `.github/workflows/` CI and release.

## License

MIT. See [LICENSE](LICENSE), [NOTICE](NOTICE) (upstream attribution), [ASSET_LICENSES.md](ASSET_LICENSES.md) and, in the npm package, `dist/THIRD_PARTY_LICENSES.txt` (bundled dependencies).
