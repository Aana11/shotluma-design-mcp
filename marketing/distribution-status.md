# Launch distribution status

Date: 2026-12-02 (Pacific). [Channel audit](../docs/distribution.md) · [Launch drafts and owner materials](launch-kit.md) · [Growth baseline](growth.md)

| Stage | Item | Evidence |
|---|---|---|
| Published package | ShotLuma Design 0.5.0 | [GitHub Release](https://github.com/Aana11/shotluma-design-mcp/releases/tag/v0.5.0) · [npm](https://www.npmjs.com/package/shotluma-design-mcp/v/0.5.0) |
| Blocked on channel permission | Codex/Claude plugin branches `stable` and `beta` still at 0.4.0 | [Release channel update returned 403](https://github.com/Aana11/shotluma-design-mcp/actions/runs/46931817057). npm 0.5.0 is available. |
| Listed | Official MCP Registry | [0.5.0](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.Aana11%2Fshotluma-design-mcp) |
| Listed | Glama | [Evaluated score and claimed badge](https://glama.ai/mcp/servers/Aana11/shotluma-design-mcp/score) |
| Listed, metadata lag | MCPRush | [0.4.0 shown, unpinned command uses npm latest](https://mcprush.com/aana11/shotluma-design-mcp) |
| Submitted, pending upstream | Awesome MCP Servers | [PR #21505](https://github.com/punkpeye/awesome-mcp-servers/pull/21505) |
| Website | Bilingual project pages, gallery and install | GitHub Pages publishes from `main:/docs`. [English](https://aana11.github.io/shotluma-design-mcp/) · [简体中文](https://aana11.github.io/shotluma-design-mcp/zh/) |
| Prepared | GitHub custom Social preview | [1280 × 640 PNG](screenshots/social-preview.png). GitHub's repository image is set separately from the website's Open Graph image. |
| Prepared | X, Reddit and Product Hunt materials | [Launch kit](launch-kit.md). Posts/launch managed by the maker. |
| Author action before publishing | V2EX, Linux.do and Show HN | [Platform facts and rules](launch-kit.md). These platforms require the author's own writing. |

Owner-side work if pursuing these channels: use GitHub repository Settings → General → Social preview to upload the PNG if a custom image is still needed. MCPRush ownership verification, LobeHub GitHub connection, and personal community accounts are separate platform actions. No paid service is needed for the website or ShotLuma.

To unblock the plugin branches, configure the repository Actions secret `CHANNEL_PUSH_TOKEN` using the permissions in [the existing release guide](../docs/RELEASING.md#one-time-setup-maintainer), then run that workflow from `main` for the existing `v0.5.0` tag.
