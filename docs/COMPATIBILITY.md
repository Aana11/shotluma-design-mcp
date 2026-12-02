# Compatibility

All clients use the same npm package (`shotluma-design-mcp`), the same stdio MCP server and the same renderer. No client gets its own copy of the engine or its own logic. What differs is only how the client is configured ([client setup](INSTALL-CLIENTS.md)).

## Status levels

| Status | Meaning |
|---|---|
| ✅ **Real client test** | The actual client application was run on a real machine and did the listed steps itself |
| 🔌 **Protocol level** | The exact command line from the documented config was launched with the official MCP SDK client and passed handshake, tool discovery, tool calls and a render/export self-test. Says nothing about the client's own UI |
| 📄 **Documented compatible** | The config follows the client's official documentation (read 2026-11-30). Not run in the client |
| ❔ **Not verified** | No evidence yet |
| ⛔ **Not supported** | Cannot work by design |

## Interactive workflow (0.5.0 development)

The workflow uses standard MCP tools, resources and a prompt. Any plain chat client can take a selection, and the assistant can offer the optional local Studio. Existing 0.4 projects and calls without `workflowMode` retain the original export path. An assistant can reuse a confirmed visual system on edits or reopen it at the user's request with `set_workflow_mode`.

The [0.5 acceptance report](ACCEPTANCE-0.5.md) includes real Codex CLI and Studio evidence and separate protocol regression coverage. The 0.5 interaction has not been re-run in the other client hosts below.

## Matrix (engine 0.3.0, Windows 11 x64, Node 24.16)

| Area | Claude Code 2.1.330 | Codex | ZCode CLI 0.16.9 | DeepSeek Harness 0.1.7-rc.2 | VS Code 1.146 / Copilot | Cursor | OpenCode |
|---|---|---|---|---|---|---|---|
| Install / register | ✅ plugin marketplace + install | ✅ with 0.2.0 (CLI 0.167)ᵃ | ✅ validate, marketplace add, install (enabled, 0 diagnostics) | ✅ `--patch` overlay composed (`--dump-config`) | ✅ `code --add-mcp` accepted (isolated profile) | 📄 | 📄 |
| First start (engine via `npx`) | ✅ local registry, cold cache | 🔌 | 🔌 | ✅ (local engine) + 🔌 (`npx`) | 🔌 | 🔌 | 🔌 |
| MCP handshake | ✅ `claude mcp list` → Connected | ✅ 0.2.0 / 🔌 0.3.0 | ✅ server registered as `plugin:shotluma-design:shotluma-design` / 🔌 | ✅ | 🔌 | 🔌 | 🔌 |
| Tool discovery | ✅ 14 tools, no duplicates | 🔌 | 🔌 | ✅ | 🔌 | 🔌 | 🔌 |
| Skills loaded | ✅ plugin skills | ✅ 0.2.0 | ✅ `shotluma-design`, `shotluma-setup` | 📄 copy to `~/.dsh/skills` (not run) | ❔ | ❔ | 📄 reads `.claude/skills` |
| Style selection (`list_visual_styles`) | 🔌 | 🔌 | 🔌 | ✅ called by the model | 🔌 | 🔌 | 🔌 |
| Screenshot import, preview, PNG export | ✅ | ✅ 0.2.0 | 🔌 | 🔌 (self-test render/export ✅) | 🔌 | 🔌 | 🔌 |
| Folder permissions (`allow`) | ✅ grant survives update | ❔ | ❔ | ❔ | ❔ | ❔ | ❔ |
| Version update | ✅ 0.3.0 → 0.3.1-e2e.1, one registration | ❔ | ❔ | ❔ (edit version) | ❔ | ❔ | ❔ |
| Uninstall keeps projects | ✅ project, assets, exports intact; reinstall reopens | ❔ | ❔ | ❔ | ❔ | ❔ | ❔ |

ᵃ Codex was verified end-to-end with the published 0.2.0 ([test report](TEST_REPORT.md)): marketplace from GitHub `stable`, install, MCP tools, a design exported from a Codex session. The Codex CLI on the test machine is currently broken (missing native package) and was not reinstalled for this run. The 0.3.0 command line is covered at the protocol level only.

Other clients: any MCP client that can launch local stdio servers is 🔌 protocol-level compatible. **Not supported** (⛔): assistants that can only connect to remote (HTTP) MCP servers, such as browser-only chat apps, because ShotLuma is a local process with local file access.

## Evidence

| Test | How to reproduce | Result (2026-11-30) |
|---|---|---|
| Claude Code plugin lifecycle | `node scripts/e2e/plugin-lifecycle.mjs --claude <claude.exe>`: isolated `CLAUDE_CONFIG_DIR`, npm cache and ShotLuma config; local registry with 0.3.0 and 0.3.1-e2e.1 tarballs | 19/19 steps: marketplace add, install, Connected, engine 0.3.0 with self-test, 14 tools, project created/rendered/exported, `allow`, marketplace update, plugin update, one registration, grant kept, A-project exported by B, uninstall, server gone, project intact, reinstall, project usable |
| ZCode plugin | `zcode plugins validate`, `marketplace add <repo>`, `install shotluma-design@shotluma`, `plugins list --json`, `skills list` with an isolated home directory | Valid manifest, marketplace `shotluma` (1 plugin) read from `.claude-plugin/marketplace.json`, installed 0.3.0 enabled, 0 diagnostics, MCP server registered, 2 skills. No model run (needs a Z.AI login) |
| DeepSeek Harness | `dsh headless --patch shotluma.yml "<prompt>"` with a `dsh-mcp-client` stdio entry (engine started from the local build) | The model called `get_server_info {selfTest:true}` (0.3.0, 320×400 PNG) and `list_visual_styles` (7 styles). The patch was passed on the command line, so the user profile was not changed |
| VS Code | `code --user-data-dir <tmp> --add-mcp '{…}'` | `Added MCP servers: shotluma-design`. GitHub Copilot is not installed on the test machine |
| All documented configs | `node scripts/e2e/client-configs.mjs`: packs the engine, serves it from a local registry, parses each documented snippet like its client and launches it | 8/8 (Claude Code / ZCode `.mcp.json`, Codex TOML, Cursor, VS Code, Copilot portable, OpenCode, DeepSeek Harness YAML with its environment scrubbing): 14 tools, 7 styles, v0.3.0, self-test PNG. First cold start ≈ 40 s, then ≈ 1.7 s |
| Engine | `npm test` (unit, rendering fidelity, MCP stdio) | see [TEST_REPORT.md](TEST_REPORT.md) |

## Platforms

| Platform | Status |
|---|---|
| Windows 11 x64, Node 24 | ✅ all tests above |
| Ubuntu x64 (Node 20, 22), Windows x64 (Node 22) | Required release CI (`full-ci.yml`): unit, rendering fidelity, MCP stdio, CLI doctor, and clean install of the tested npm tarball with PNG export |
| macOS arm64 (Node 22) | On-demand verification via `macos-ci.yml`, separate from publishing. macOS verification for v0.5.0 has not been completed |
| macOS x64, Linux arm64 | ❔ expected to work (Node, sharp and Chromium support them), not tested |

## Requirements

| | |
|---|---|
| Node.js | 20.10 or newer |
| Browser | Installed Chrome / Edge / Chromium, or Chromium downloaded once by `setup` (~150 MB) |
| Disk | ~30 MB engine in the npm cache |
| Network | Only for the first download of the engine and Chromium |
| Fonts | System fonts or imported font files. CJK text needs a CJK font (Microsoft YaHei, PingFang SC, Noto Sans CJK, …) |

## Versions

[Semantic Versioning](https://semver.org): major = incompatible changes, minor = compatible features, patch = fixes, `-beta.N` = pre-release. The npm package, plugin manifests, marketplace entries, `server.json` and the GitHub Release always carry the same version (`npm run check:version`). Plugins run exactly the engine version they were released with.

| Engine | Project format (`schemaVersion`) | Node.js |
|---|---|---|
| 0.1.x – 0.3.x | 1 | ≥ 20.10 |

Newer engines open older projects. Older engines refuse newer schema versions with `SCHEMA_TOO_NEW`. Note: a 0.2.x engine that *saves* a project edited with 0.3 drops the 0.3 fields (visual system, preview flags, `screenDisplay`).
