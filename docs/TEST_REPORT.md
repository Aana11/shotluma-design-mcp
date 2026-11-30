# Test report

## 0.3.0 (pre-release checks, 2026-11-30)

Machine: Windows 11 Pro x64, Node.js 24.16.0. Nothing was published: clients installed 0.3.0 from a local registry serving `npm pack` tarballs. Status levels and the full matrix: [COMPATIBILITY.md](COMPATIBILITY.md).

| Check | Result |
|---|---|
| `npm test` (unit, rendering fidelity, MCP stdio) | see the final run in the release notes of this version |
| Claude Code 2.1.330: `scripts/e2e/plugin-lifecycle.mjs` | 19/19: install, Connected, 14 tools, design + export, `allow`, update 0.3.0 → 0.3.1-e2e.1, one registration, grant kept, old project exported by the new engine, uninstall keeps projects, reinstall |
| ZCode CLI 0.16.9 (isolated home) | `plugins validate` ✔, `marketplace add` read `.claude-plugin/marketplace.json` ✔, install ✔ (enabled, 0 diagnostics, MCP `plugin:shotluma-design:shotluma-design`, 2 skills). No model run |
| DeepSeek Harness 0.1.7-rc.2 | `--patch` overlay composed; headless run: the model called `get_server_info` (self-test 320×400 PNG) and `list_visual_styles` (7 styles) |
| VS Code 1.146 (isolated profile) | `code --add-mcp` → `Added MCP servers: shotluma-design`. Copilot not installed |
| `scripts/e2e/client-configs.mjs` | 8/8 documented configs launch a working server (14 tools, 7 styles, self-test). First cold `npx` start ≈ 40 s, later ≈ 1.7 s |
| Gallery (`npm run gallery`) | 10 projects, 15 pages exported through the integrity gate, 0 errors; every protected layer passes the occlusion proof; 1:1 proof: 0 of 3,759,360 pixels differ from the source |
| Codex | Not re-run: the Codex CLI on this machine is missing its native package. Last real-client result: 0.2.0 below |

---

# 0.2.0 plugin release

Date: 2026-11-30. Machine: Windows 11 Pro x64 (10.0.26300), Node.js 24.16.0, npm 12.0.2, Claude Code 2.1.330, Codex CLI 0.167.0-alpha.3.2, Playwright Chromium 1234.

Two phases:

1. **Release acceptance**: the published `shotluma-design-mcp@0.2.0` from npm, the GitHub Release `v0.2.0` and the `stable` marketplace branch, installed in real clients.
2. **Pre-release rehearsal**: local checks and a full install/update/uninstall cycle against a local registry that serves real `npm pack` tarballs (`scripts/e2e/local-registry.mjs`), before anything was published.

## 1. Release acceptance (published 0.2.0)

Release pipeline: tag `v0.2.0` on merge commit `6d536f6` → [Release run 46416663107](https://github.com/Aana11/shotluma-design-mcp/actions/runs/46416663107): version check, full test matrix, npm publish with provenance, install check from the public registry, GitHub Release, `stable`/`beta` branches. Every step succeeded.

| Check | Result |
|---|---|
| `npm view shotluma-design-mcp@0.2.0 version` | `0.2.0`; dist-tag `latest` = `0.2.0` |
| `npx -y shotluma-design-mcp@0.2.0 --version` in an empty folder with an empty npm cache | `0.2.0` (cold download 25 s) |
| [GitHub Release v0.2.0](https://github.com/Aana11/shotluma-design-mcp/releases/tag/v0.2.0) assets | `shotluma-design-mcp-0.2.0.tgz`, `shotluma-design-plugin-0.2.0.zip`, `SHA256SUMS`; `sha256sum -c` passes; the release tarball is byte-identical to the npm tarball |
| Marketplace channel | `stable` and `beta` point at `6d536f6` |

### Codex (Codex CLI 0.167, Windows, the developer's own Codex setup)

| Step | Result |
|---|---|
| `codex plugin marketplace add Aana11/shotluma-design-mcp --ref stable` | ✔ cloned `https://github.com/Aana11/shotluma-design-mcp.git#stable` |
| `codex plugin add shotluma-design@shotluma` | ✔ installed, enabled, 0.2.0 in `~/.codex/plugins/cache/shotluma/shotluma-design/0.2.0` |
| `codex mcp get shotluma-design` | ✔ stdio, `npx -y shotluma-design-mcp@0.2.0 serve`, `startup_timeout_sec: 180` |
| Codex session (`codex exec`) calling the MCP tools | ✔ `get_server_info` (0.2.0, self-test PNG in 517 ms) → `create_project` → `apply_operations` (background + text) → `export_design`: a valid 1080×1350 PNG, checked visually |
| `config.toml` changes | only the `shotluma` marketplace entry and the plugin's `enabled = true` |

**Finding: the first Codex conversation after installing did not see the tools.** Codex launched `npx` (the engine appeared in the npm cache at that moment), but the first start downloads the engine (≈25 s) and the reply was written before the server was ready. The next conversation, with a warm cache (≈2 s start), used all tools. The README tells users to start a new conversation once, or to run `setup` first.

This also settles a pre-release open question: Codex on Windows starts `npx` from `.mcp.json` without a `cmd /c` wrapper.

### Claude Code (2.1.330, Windows, isolated config)

| Step | Result |
|---|---|
| `claude plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable` | ✔ |
| `claude plugin install shotluma-design@shotluma` | ✔ 0.2.0 |
| `claude mcp list` | ✔ `plugin:shotluma-design:shotluma-design: npx -y shotluma-design-mcp@0.2.0 serve - ✔ Connected` (engine from public npm) |

### CI on the released commit

Linux x64 (Node 20, 22), Windows x64 (Node 22) and macOS arm64 (Node 22): type check, 76 unit/rendering/MCP tests, `doctor`, and `check-package.mjs` (clean install of the packed tarball, stdio MCP handshake, render + PNG export self-test) all pass. macOS CI found two problems before release, now fixed: localized font names (`蘋方-簡` for PingFang SC) caused false `FONT_MISSING` reports, and an inherited `npm_config_allow_scripts` broke `npm run test:package`.

## 2. Pre-release rehearsal

| Area | How | Result |
|---|---|---|
| Type check | `npm run typecheck` | pass |
| Unit, rendering fidelity, MCP stdio | `npm test`: 9 files, 76 tests, including byte-exact screenshot fidelity, 1:1 pixel equality, occlusion proof, the full design loop over stdio with the official SDK client, restart and reopen, and font-name matching across platforms | pass |
| Version consistency | `npm run check:version` / `--tag v0.2.0` | pass; a wrong tag is rejected |
| Plugin and marketplace manifests | `npm run check:plugin`; `claude plugin validate .` and `claude plugin validate plugins/shotluma-design` | pass (1 stdio MCP server, 2 skills) |
| npm package | `npm run test:package`: pack (44 files, 405 KB), file allow/deny list, clean `--omit=dev` install (7 packages on Windows, no TypeScript), CLI `--version`, stdio MCP (`initialize` version, 11 tools, `get_server_info` render + PNG export self-test), no protocol noise on stdout | pass |
| Standalone MCP (non-plugin) | integration test drives `node dist/cli.js --allow …` over stdio | pass |
| Codex manifest (isolated `CODEX_HOME`, local marketplace folder) | `codex plugin marketplace add`, `codex plugin add`, `codex mcp list` | ✔ installed and registered |
| Install, update, uninstall (Claude Code) | `scripts/e2e/plugin-lifecycle.mjs`, isolated `CLAUDE_CONFIG_DIR`, npm cache and ShotLuma config | 19/19 steps pass (below) |

### Plugin lifecycle (Claude Code, `scripts/e2e/plugin-lifecycle.mjs`)

| Step | Result |
|---|---|
| Build engine A (0.2.0) and B (0.2.1-e2e.1), serve them from a local registry | ✔ |
| `claude plugin marketplace add <marketplace folder>` | ✔ |
| `claude plugin install shotluma-design@shotluma` → 0.2.0 in `plugins/cache/shotluma/shotluma-design/0.2.0` | ✔ |
| `claude mcp list`: `… shotluma-design-mcp@0.2.0 serve – ✔ Connected` | ✔ |
| Installed `.mcp.json` command: engine reports 0.2.0, self-test renders and exports a PNG | ✔ |
| 11 tools discovered, no duplicates | ✔ |
| Create project, import screenshot, device + text layers, render preview, export 1080×1920 PNG | ✔ |
| `allow <folder>` stored in the user config | ✔ |
| Marketplace moved to B → `claude plugin marketplace update shotluma` | ✔ |
| `claude plugin update shotluma-design@shotluma` → 0.2.1-e2e.1 | ✔ |
| Client runs B, exactly one ShotLuma server registered | ✔ |
| Engine reports B (`initialize` and `get_server_info`) | ✔ |
| Folder granted under A still allowed under B | ✔ |
| Project created by A opens (same asset SHA-256) and exports with B | ✔ |
| `claude plugin uninstall shotluma-design@shotluma` | ✔ |
| Server no longer listed by `claude mcp list` | ✔ |
| Project, imported asset and exported PNG still on disk | ✔ |
| Reinstall: connected, B, project opens | ✔ |

### First-start timing (Claude Code, Windows, default 30 s MCP timeout)

| Package layout | Cold npm cache | Warm |
|---|---|---|
| Before bundling (~110 runtime packages) | **33 s — timed out** | 2 s |
| As released (bundled; 7 runtime packages on Windows) | 22–25 s — connected | 1.8 s |

Cold-start time depends on network speed. On a slow connection the first start can still exceed Claude Code's 30 s default; the README and the setup skill cover this (`npx -y shotluma-design-mcp@0.2.0 setup` once, then reconnect). The Codex manifest sets `startup_timeout_sec = 180`.

## Not verified

| Item | Status / coverage |
|---|---|
| Update and uninstall in Codex with a real second release | Codex install and use are verified with 0.2.0. Updating needs a newer release; `codex plugin marketplace upgrade` and `codex plugin remove` were not run |
| Update from GitHub `stable` in Claude Code | Verified with the local rehearsal (A → B), not yet with two published releases |
| Trusted publishing (OIDC) | 0.2.0 was published by the Release workflow with an `NPM_TOKEN` secret and `--provenance`. Trusted publishing is not configured yet |
| macOS x64, Linux arm64, manual macOS/Linux use | CI covers Linux x64 and macOS arm64 only |
| `setup` downloading Chromium | Not run on this machine (Playwright Chromium was already present). CI installs Chromium with Playwright's own `install chromium` |
