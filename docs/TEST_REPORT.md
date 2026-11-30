# Test report — 0.2.0 plugin release

Date: 2026-11-30. Machine: Windows 11 Pro x64 (10.0.26300), Node.js 24.16.0, npm 12.0.2, Claude Code 2.1.330, Playwright Chromium 1234.

Nothing was published to npm or GitHub for these tests. npm distribution was rehearsed with a local registry (`scripts/e2e/local-registry.mjs`) that serves real `npm pack` tarballs; all other packages came from the public registry.

## Verified on this machine

| Area | How | Result |
|---|---|---|
| Type check | `npm run typecheck` | pass |
| Unit, rendering fidelity, MCP stdio | `npm test` — 8 files, 73 tests (62 existing + 11 new), including byte-exact screenshot fidelity, 1:1 pixel equality, occlusion proof, full design loop over stdio with the official SDK client, restart and reopen | pass |
| Version consistency | `npm run check:version` / `--tag v0.2.0` | pass; wrong tag rejected |
| Plugin and marketplace manifests | `npm run check:plugin`; `claude plugin validate .` and `claude plugin validate plugins/shotluma-design` | pass (Claude Code lists 1 stdio MCP server and 2 skills) |
| npm package | `node scripts/check-package.mjs`: pack (43 files, 402 KB), file allow/deny list, clean `--omit=dev` install of the tarball (7 packages, no TypeScript), CLI `--version`, stdio MCP (`initialize` version, 11 tools, `get_server_info` with render + PNG export self-test), no protocol noise on stdout | pass |
| Standalone MCP (non-plugin) | integration test drives `node dist/cli.js --allow …` over stdio | pass |
| Install from marketplace | `scripts/e2e/plugin-lifecycle.mjs` with the real Claude Code CLI, isolated `CLAUDE_CONFIG_DIR`, npm cache and ShotLuma config | 19/19 steps pass (below) |

### Plugin lifecycle (Claude Code, `scripts/e2e/plugin-lifecycle.mjs`)

| Step | Result |
|---|---|
| Build engine A (0.2.0) and B (0.2.1-e2e.1), serve them from a local registry | ✔ |
| `claude plugin marketplace add <marketplace folder>` | ✔ |
| `claude plugin install shotluma-design@shotluma` → installed 0.2.0 in `plugins/cache/shotluma/shotluma-design/0.2.0` | ✔ |
| `claude mcp list`: `plugin:shotluma-design:shotluma-design … @0.2.0 serve – ✔ Connected` | ✔ |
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
| 0.2.0 before bundling (~110 runtime packages) | **33 s — timed out** | 2 s |
| 0.2.0 as released (bundled; 7 runtime packages) | 22 s — connected | 1.8 s |

Cold-start time depends on network speed. On a slow connection the first start can still exceed 30 s; the README and the setup skill cover this (`npx -y shotluma-design-mcp@0.2.0 setup` once, then reconnect). The Codex manifest sets `startup_timeout_sec = 180`.

## Not verified here

| Item | Status / coverage |
|---|---|
| Codex client install, update and uninstall | Not run: no Codex CLI on PATH, and the maintainer asked to skip local Codex verification. The Codex manifest, `.mcp.json` and marketplace follow the official format (field names checked against OpenAI's plugin docs and Codex's own bundled plugins) and pass `check:plugin` |
| Codex on Windows starting `npx` | Unknown whether Codex resolves `npx.cmd` without a shell. Claude Code does (verified). If it fails, the standalone `cmd /c npx …` config in the README is the workaround |
| Marketplace from GitHub with `#stable` / `--ref stable` | Needs the branch on GitHub. Verified only that Claude Code parses `https://…git#stable` as a branch ref (the clone failed because `stable` does not exist yet) and that plain `owner/repo` clones the public repository |
| npm publish, trusted publishing, GitHub Release, channel branch update | Workflow written, not executed (needs npm publishing access, repository settings and a pushed tag) |
| macOS, Linux | CI matrix configured (ubuntu Node 20/22, macOS, Windows), not yet run |
| `setup` downloading Chromium | Not run on this machine (a Playwright Chromium was already present, and `setup` was not run against the real user folders). The download path is Playwright's own `install chromium` |
