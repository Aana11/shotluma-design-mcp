# Client setup

Every client runs the same npm package and the same command:

```text
npx -y shotluma-design-mcp@0.5.0 serve
```

There is one engine and one MCP server. The clients differ only in where the entry is written. The JSON, TOML and YAML snippets below are the ones `scripts/e2e/client-configs.mjs` parses and launches in its protocol test (see [COMPATIBILITY.md](COMPATIBILITY.md)). Pin an exact version and replace it when you update.

Before you start: Node.js ≥ 20.10. To avoid a first-start timeout, run `npx -y shotluma-design-mcp@0.5.0 setup` once (see [INSTALL.md](../INSTALL.md#4-pre-download-the-engine-avoids-a-first-start-timeout)). Use **either** the plugin **or** a manual entry, never both.

## Claude Code — plugin

```bash
claude plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable
claude plugin install shotluma-design@shotluma
```

Inside Claude Code: `/plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable`, then `/plugin install shotluma-design@shotluma`. Restart or start a new session. `#stable` follows tested releases, `#beta` follows pre-releases, and `#v0.3.0` pins one version.

Manual alternative (no skills): `claude mcp add shotluma-design -- npx -y shotluma-design-mcp@0.5.0 serve`.

## Codex — plugin

```bash
codex plugin marketplace add Aana11/shotluma-design-mcp --ref stable
codex plugin add shotluma-design@shotluma
```

Start a new conversation. The plugin sets `startup_timeout_sec = 180`. The very first conversation after installing can start before the engine has downloaded. If the tools are missing, start one more conversation.

Manual alternative (`~/.codex/config.toml`):

```toml
[mcp_servers.shotluma-design]
command = "npx"
args = ["-y", "shotluma-design-mcp@0.5.0", "serve"]
startup_timeout_sec = 180
tool_timeout_sec = 600
```

## ZCode — the same plugin

ZCode looks for `.zcode-plugin/plugin.json` and falls back to `.claude-plugin/plugin.json`, so it installs the Claude Code plugin unchanged. Desktop app: **Plugin Marketplace → Add → Add plugin marketplace**, enter `Aana11/shotluma-design-mcp`, accept the risk notice, then install **ShotLuma Design**. CLI (local folder, as tested):

```bash
zcode plugins marketplace add <path-to-a-clone> --scope user
zcode plugins install shotluma-design@shotluma --scope user
```

Result: the plugin is enabled, the skills `shotluma-design` and `shotluma-setup` are available, and the MCP server `plugin:shotluma-design:shotluma-design` is registered. The plugin sets `timeoutMs: 180000` for slow first starts. Community reports say older ZCode CLI builds may not fetch *remote* marketplaces. If that happens, use the desktop app.

Manual alternative: `~/.zcode/cli/config.json` → `mcp.servers`, or `~/.agents/mcp.json`:

```json
{ "mcpServers": { "shotluma-design": { "command": "npx", "args": ["-y", "shotluma-design-mcp@0.5.0", "serve"], "timeoutMs": 180000 } } }
```

## DeepSeek Harness

DeepSeek Harness connects MCP servers through `@deepseek-ai/dsh-mcp-client`. Add an entry to your profile's patch file, for example `~/.dsh/profiles/<profile>/cordis.patch.yml` (keep your existing entries):

```yaml
- insert:
    - id: mcp-shotluma-design
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: shotluma
        transport: stdio
        command: npx
        args: ['-y', 'shotluma-design-mcp@0.5.0', 'serve']
        toolCallTimeoutMs: 600000
```

The tools appear as `mcp__shotluma__<tool>`. Check the composed config without starting anything: `dsh --profile <profile> --dump-config`. To try it without editing the profile, pass the snippet as an overlay: `dsh <profile> --patch shotluma.yml`.

**Design skill:** copy `plugins/shotluma-design/skills/shotluma-design/SKILL.md` to `~/.dsh/skills/shotluma-design/SKILL.md` (and `shotluma-setup` the same way). DeepSeek Harness scans that folder.

Note: DeepSeek Harness removes environment variables whose names contain KEY, TOKEN, SECRET or PASSWORD (and `DSH_*`) before starting a server. ShotLuma needs none of them. To set ShotLuma options, use `env:` in the entry (for example `SHOTLUMA_BROWSER_PATH`).

## Cursor

`~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "shotluma-design": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "shotluma-design-mcp@0.5.0", "serve"]
    }
  }
}
```

## OpenCode

`opencode.json` in the project, or the global OpenCode config:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "shotluma-design": {
        "type": "local",
        "command": ["npx", "-y", "shotluma-design-mcp@0.5.0", "serve"],
        "timeout": { "startup": 180000 }
      }
    }
  }
}
```

Older OpenCode versions put the server directly under `"mcp": { "shotluma-design": { … } }`. Check your version's docs. OpenCode also reads skills from `.claude/skills/` and `~/.claude/skills/`, so copy `SKILL.md` there as `shotluma-design/SKILL.md`.

## VS Code / GitHub Copilot

From a terminal (VS Code adds it to your user MCP configuration):

```bash
code --add-mcp "{\"name\":\"shotluma-design\",\"type\":\"stdio\",\"command\":\"npx\",\"args\":[\"-y\",\"shotluma-design-mcp@0.5.0\",\"serve\"]}"
```

Or per workspace, `.vscode/mcp.json`:

```json
{ "servers": { "shotluma-design": { "type": "stdio", "command": "npx", "args": ["-y", "shotluma-design-mcp@0.5.0", "serve"] } } }
```

Newer Copilot releases also read the portable format in `~/.copilot/mcp-config.json` or `<workspace>/.mcp.json`:

```json
{ "mcpServers": { "shotluma-design": { "type": "stdio", "command": "npx", "args": ["-y", "shotluma-design-mcp@0.5.0", "serve"], "tools": ["*"] } } }
```

## Any other MCP client

Run `npx -y shotluma-design-mcp@0.5.0 serve` as a local stdio server. Useful additions to the args:

- `--allow <folder>` allows a folder for this client only (alternative to the persistent `allow` command).
- `--no-image-return` never returns image content to the client.
- Windows clients that cannot start `npx`: `"command": "cmd", "args": ["/c", "npx", "-y", "shotluma-design-mcp@0.5.0", "serve"]`.

## Update and uninstall

| Client | Update | Uninstall |
|---|---|---|
| Claude Code | `claude plugin marketplace update shotluma`, then `claude plugin update shotluma-design@shotluma`, restart | `claude plugin uninstall shotluma-design@shotluma`, then `claude plugin marketplace remove shotluma` |
| Codex | `codex plugin marketplace upgrade shotluma`, then update in the plugin directory | `codex plugin remove shotluma-design@shotluma`, then `codex plugin marketplace remove shotluma` |
| ZCode | Marketplace sources → refresh, then update the plugin (`zcode plugins update shotluma-design@shotluma`) | Uninstall in Plugin Marketplace (`zcode plugins uninstall shotluma-design@shotluma`) |
| Config-based clients | Change `@0.3.0` to the new version, run `setup` once for it, restart | Delete the `shotluma-design` entry |

Updates and uninstalls never delete projects, exports, `Documents/ShotLuma`, folder grants or the browser cache. To pin or roll back a plugin, re-add the marketplace with a tag (`--ref v0.3.0` in Codex, `…shotluma-design-mcp.git#v0.3.0` in Claude Code). A project saved by a newer engine reports `SCHEMA_TOO_NEW` in an older one. Update the engine rather than editing `design.json`.
