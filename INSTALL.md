# Installing ShotLuma Design — guide for AI assistants

This page is written for an AI assistant installing ShotLuma Design for its user. People can follow it too. The per-client config snippets are in [docs/INSTALL-CLIENTS.md](docs/INSTALL-CLIENTS.md).

**Copy this to your assistant:**

```text
Install ShotLuma Design for me by following https://github.com/Aana11/shotluma-design-mcp/blob/main/INSTALL.md
Use the native plugin if this app supports one, otherwise add the MCP server. Ask me before
changing any setting, granting folder access or downloading a browser, then run the test render.
```

```text
请按照 https://github.com/Aana11/shotluma-design-mcp/blob/main/INSTALL.md 为我安装 ShotLuma Design。
当前应用支持原生插件就用插件，否则添加 MCP 服务器。修改任何设置、授权文件夹访问或下载浏览器之前先问我，
最后运行一次测试渲染。
```

---

## Rules for the installing assistant

1. **Ask before you change anything.** Tell the user what you will change (which file or command) and wait for a yes before you edit a config file, install a plugin, download a browser or grant folder access.
2. **Change only ShotLuma's entry.** Edit or add the single `shotluma-design` server or plugin entry. Never reformat, reorder or remove other entries, and never touch unrelated settings.
3. **Never widen file access silently.** Do not add `--allow` folders, and do not run `allow`, unless the user named that folder. Never grant a drive root or the whole home folder.
4. **Register once.** Use the plugin *or* the MCP server entry, not both (step 3).
5. **Pin an exact version** in configs: `shotluma-design-mcp@X.Y.Z`, never `@latest`, so updates are deliberate.
6. **Report honestly.** If a step fails, show the error and stop. Do not claim the install works until the test render (step 7) succeeds.

## 1. Detect the client

Use the first match, then confirm it with the user if you are unsure.

| Signal | Client | Path |
|---|---|---|
| `claude` CLI available, `~/.claude/` exists, or you are Claude Code | Claude Code | Plugin |
| `codex` CLI, `~/.codex/config.toml` | Codex | Plugin |
| ZCode app or `~/.zcode/` | ZCode | Plugin (Claude Code compatible) |
| `dsh` CLI, `~/.dsh/profiles/` | DeepSeek Harness | MCP entry + skill copy |
| `~/.cursor/` or `.cursor/` in the project | Cursor | MCP entry |
| `opencode.json` / `opencode.jsonc`, `~/.config/opencode/` | OpenCode | MCP entry (+ skill copy) |
| VS Code with GitHub Copilot | VS Code / Copilot | `code --add-mcp` or `mcp.json` |
| Anything else that runs local stdio MCP servers | Generic | MCP entry |

Web-only assistants that can only reach remote (HTTP) MCP servers are **not supported**. ShotLuma is a local stdio server.

## 2. Check the prerequisites

```bash
node --version            # needs v20.10 or newer
npm view shotluma-design-mcp version   # latest stable version, to pin in step 4
```

- If Node.js is missing or older than 20.10, stop and ask the user to install it from <https://nodejs.org> (LTS).
- If the user wants a specific version, use it. Otherwise pin the version `npm view` printed. Pre-releases are only on the `beta` tag (`npm view shotluma-design-mcp@beta version`).

## 3. Avoid duplicate registration

Check whether ShotLuma is already installed before adding it:

| Client | Check |
|---|---|
| Claude Code | `claude plugin list` and `claude mcp list` |
| Codex | `codex mcp list`, and the plugin directory in Codex |
| ZCode | `zcode plugins list` or Plugin Marketplace → Installed |
| DeepSeek Harness | search the profile's `cordis.patch.yml` for `shotluma` |
| Cursor, OpenCode, VS Code, others | search the client's MCP config for `shotluma-design` |

If it is already there, update it (step 8) instead of adding a second copy. If both a plugin and a manual MCP entry exist, ask the user which one to keep and remove the other. Otherwise every tool appears twice.

## 4. Pre-download the engine (avoids a first-start timeout)

The first launch downloads the engine (about 30 MB). Some clients give a server only 30 seconds to start. Run this once, replacing `X.Y.Z` with the version from step 2:

```bash
npx -y shotluma-design-mcp@X.Y.Z setup
```

`setup` is idempotent. It checks Node, finds an installed Chrome, Edge or Chromium (or downloads Chromium once, about 150 MB), creates the `Documents/ShotLuma` workspace, renders and exports a test PNG, and checks fonts. **Ask before running it on a metered connection or if no browser is installed**, because of the Chromium download. To skip the download and use a specific browser, set `SHOTLUMA_BROWSER_PATH`.

## 5. Install

Use the [client-specific snippet](docs/INSTALL-CLIENTS.md). In short:

- **Claude Code**: `claude plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable`, then `claude plugin install shotluma-design@shotluma`.
- **Codex**: `codex plugin marketplace add Aana11/shotluma-design-mcp --ref stable`, then `codex plugin add shotluma-design@shotluma`.
- **ZCode**: Plugin Marketplace → Add → `Aana11/shotluma-design-mcp`, then install ShotLuma Design. The desktop app is the reliable route for remote marketplaces.
- **Every other client**: add one server entry that runs `npx -y shotluma-design-mcp@X.Y.Z serve` with a startup timeout of at least 60–180 s where the client supports one.
- **Design skill** (better results in clients that read Agent Skills: DeepSeek Harness, OpenCode, and others): copy [`plugins/shotluma-design/skills/shotluma-design/SKILL.md`](plugins/shotluma-design/skills/shotluma-design/SKILL.md) into the client's skills folder as `shotluma-design/SKILL.md`. Plugins already include it.

## 6. Windows notes

- Most clients (Claude Code, Codex, ZCode, Cursor, VS Code, DeepSeek Harness) start `npx` directly. If a client reports `spawn npx ENOENT` or `EINVAL`, use `"command": "cmd"` with `"args": ["/c", "npx", "-y", "shotluma-design-mcp@X.Y.Z", "serve"]`.
- Paths in JSON need escaped backslashes (`"D:\\Designs"`) or forward slashes (`"D:/Designs"`).
- Corporate proxies: npm must reach the registry once. Set `npm config set proxy …` only if the user asks.

## 7. Verify with a minimal test render

Restart the client or start a new session so it loads the server. Then call the MCP tool:

```text
get_server_info { "selfTest": true }
```

Expect `version` = the pinned version and `selfTest.ok = true` with a `320x400 PNG`. This renders and exports a test image in a temporary folder and deletes it afterwards. If the tool is not visible yet (first start still downloading), wait and start a new session once. Without MCP access, run the same check in a terminal:

```bash
npx -y shotluma-design-mcp@X.Y.Z doctor
```

Then tell the user what was installed, where the config entry is, and that their workspace is `Documents/ShotLuma`.

## 8. File access (only when asked)

ShotLuma may read and write only in: the folder the client works in, `Documents/ShotLuma`, roots the client announces, and folders the user granted. If the user's screenshots are elsewhere, **ask** whether to grant that one folder:

```bash
npx -y shotluma-design-mcp@X.Y.Z allow "<the folder the user named>"
```

Grants persist in the user config file and survive updates. `npx -y shotluma-design-mcp@X.Y.Z allowed` lists them, and `disallow "<folder>"` removes one.

## 8b. Studio (optional, 0.4)

Nothing extra to install. If the user wants a visual workbench, call `open_studio {project}` (or run `npx shotluma-design-mcp studio <project folder>`). It binds to 127.0.0.1 only and stops with the server. In headless environments (SSH, containers) no browser opens; give the user the returned link only if they can reach that machine's loopback address.

## 9. Update, uninstall, keep projects

| Action | Plugin clients | Config clients |
|---|---|---|
| Update | Claude Code: `claude plugin marketplace update shotluma` + `claude plugin update shotluma-design@shotluma` · Codex: `codex plugin marketplace upgrade shotluma` · ZCode: Marketplace sources → refresh, then update | Change `@X.Y.Z` to the new version, run `setup` for it once, restart the client |
| Uninstall | Claude Code: `claude plugin uninstall shotluma-design@shotluma` · Codex: `codex plugin remove shotluma-design@shotluma` · ZCode: uninstall in Plugin Marketplace | Delete only the `shotluma-design` entry |

Updating or uninstalling **never deletes** the user's projects, exports, imported screenshots, `Documents/ShotLuma`, folder grants or the browser cache. Do not delete those unless the user explicitly asks. Their locations are in [docs/REFERENCE.md](docs/REFERENCE.md#file-locations).
