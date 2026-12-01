# Registries, directories and repository metadata

Status checked on 2026-11-30. All listings point at the same npm package, `shotluma-design-mcp`, run over stdio.

## Official MCP Registry

| | |
|---|---|
| Server name | `io.github.Aana11/shotluma-design-mcp` (`mcpName` in `package.json`, `name` in [`server.json`](../server.json)) |
| Schema | `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json` |
| Package | npm `shotluma-design-mcp`, `runtimeHint: npx`, argument `serve`, transport `stdio` |
| Status | **Not listed yet.** `GET https://registry.modelcontextprotocol.io/v0/servers?search=shotluma` returns 0 entries |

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

## Other directories

| Directory | Status | What to do |
|---|---|---|
| **Glama** | **Listed, not claimed**: [glama.ai/mcp/servers/Aana11/shotluma-design-mcp](https://glama.ai/mcp/servers/Aana11/shotluma-design-mcp). Its README copy is outdated, and its tool-quality (TDQS) score was 3.9/5 on 2026-11-30 | Claim the listing with the GitHub account (Claim button). It re-indexes from the repository. 0.3.0 addresses the TDQS notes (clearer inspect/render/validate roles, `list_projects`, `delete_project`, single-layer `inspect_design`). Do not submit again |
| **PulseMCP** | Not listed | Submissions are paused. PulseMCP says it will pick up servers from the official MCP Registry, so publishing there is enough |
| **GitHub MCP Registry** (github.com/mcp) | Not found | No public submission process is documented. Listings appear to come from the official registry. Do nothing else |
| **Smithery** | Unknown (search and publishing pages returned 404 to our checks) | Check manually at smithery.ai while signed in before submitting, to avoid a duplicate |

## GitHub repository metadata

The npm keywords are in `package.json`. Commands for the repository (run as a maintainer):

```bash
gh repo edit Aana11/shotluma-design-mcp \
  --description "Turn screenshots into stunning App Store images, device mockups and marketing graphics with any compatible MCP AI assistant. Local, editable, no AI redrawing." \
  --homepage "https://www.npmjs.com/package/shotluma-design-mcp" \
  --add-topic mcp,mcp-server,model-context-protocol,ai-agent,ai-design,codex,claude-code,ai-tools,design-tools,app-store,app-store-screenshots,screenshot-generator,device-mockup,marketing,graphic-design,indie-hacker,local-first,open-source,cross-platform,privacy
```

**Social preview** cannot be set through the API. Go to Settings → General → Social preview → Edit → Upload [`docs/media/social-preview.png`](media/social-preview.png) (1280×640, rendered by the engine).

**License detection.** GitHub reported `NOASSERTION` because the upstream credit line started with "Portions copyright", which GitHub's license matcher treats as license text. The line now starts with "Copyright", like a normal copyright line, and still credits the upstream. The upstream attribution in [NOTICE](../NOTICE) and the asset terms in [ASSET_LICENSES.md](../ASSET_LICENSES.md) are unchanged. After pushing, check with `gh api repos/Aana11/shotluma-design-mcp/license --jq .license.spdx_id` (expect `MIT`).
