# Registries, directories and repository metadata

This page documents how to publish the canonical npm/stdio record. See the [current channel audit](distribution.md) for live listing and marketplace status.

## Official MCP Registry

| | |
|---|---|
| Server name | `io.github.Aana11/shotluma-design-mcp` (`mcpName` in `package.json`, `name` in [`server.json`](../server.json)) |
| Schema | `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json` |
| Package | npm `shotluma-design-mcp`, `runtimeHint: npx`, argument `serve`, transport `stdio` |
| Status | [Official published records](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.Aana11%2Fshotluma-design-mcp) |

How it works: the registry stores metadata only and verifies npm ownership by reading `mcpName` from the **published** npm package. 0.2.0 on npm has no `mcpName`, so the first version that can be listed is the first one published with this `package.json` (0.3.0). Each version can be published once.

Publish (maintainer, after `npm publish` of the same version):

```powershell
# Windows: install mcp-publisher (official instructions)
$arch = if ([System.Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -eq "Arm64") { "arm64" } else { "amd64" }; Invoke-WebRequest -Uri "https://github.com/modelcontextprotocol/registry/releases/latest/download/mcp-publisher_windows_$arch.tar.gz" -OutFile "mcp-publisher.tar.gz"; tar xf mcp-publisher.tar.gz mcp-publisher.exe; rm mcp-publisher.tar.gz
```

```bash
mcp-publisher validate          # checks server.json against the schema
mcp-publisher login github      # device flow, as the GitHub user Aana11
mcp-publisher publish
curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.Aana11/shotluma-design-mcp"
```

The release workflow can do this automatically after the npm publish with GitHub OIDC (`mcp-publisher login github-oidc`, `id-token: write`). That step is [`.github/workflows/mcp-registry.yml`](../.github/workflows/mcp-registry.yml): `release.yml` calls it after the npm version is verified installable, nothing else waits for it, and it can be retried on its own with `gh workflow run mcp-registry.yml -f tag=vX.Y.Z`. The namespace check is case-sensitive in some registry versions. If `publish` rejects the name, compare it with the login that `mcp-publisher login` reports.

`npm run check:version` keeps `server.json` (`version`, `packages[].version`), `package.json`, the plugin manifests and both marketplaces on the same version, and checks that `mcpName` equals the `server.json` name and that the description has at most 100 characters.

## GitHub repository metadata

The npm keywords are in `package.json`. Commands for the repository (run as a maintainer):

```bash
gh repo edit Aana11/shotluma-design-mcp \
  --description "Turn real app screenshots into editable App Store images, device mockups and launch graphics. Local-first MCP for Codex, Claude Code and more." \
  --homepage "https://aana11.github.io/shotluma-design-mcp/" \
  --add-topic mcp,mcp-server,model-context-protocol,ai-agent,ai-design,codex,claude-code,ai-tools,design-tools,app-store,app-store-screenshots,screenshot-generator,device-mockup,marketing,graphic-design,indie-hacker,local-first,open-source,cross-platform,privacy
```

**Social preview** cannot be set through the API. Go to Settings → General → Social preview → Edit → Upload [`marketing/screenshots/social-preview.png`](../marketing/screenshots/social-preview.png) (1280×640, rendered by the engine).

**License detection.** GitHub reported `NOASSERTION` because the upstream credit line started with "Portions copyright", which GitHub's license matcher treats as license text. The line now starts with "Copyright", like a normal copyright line, and still credits the upstream. The upstream attribution in [NOTICE](../NOTICE) and the asset terms in [ASSET_LICENSES.md](../ASSET_LICENSES.md) are unchanged. After pushing, check with `gh api repos/Aana11/shotluma-design-mcp/license --jq .license.spdx_id` (expect `MIT`).
