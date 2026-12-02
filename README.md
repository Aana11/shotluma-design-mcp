<div align="center">

<img src="plugins/shotluma-design/assets/logo.png" width="96" alt="ShotLuma Design logo">

# ShotLuma Design

### Turn real app screenshots into beautiful marketing graphics.

Create App Store images, device mockups and launch graphics without redrawing your app. ShotLuma runs on your computer and keeps every design editable.

[![npm](https://img.shields.io/npm/v/shotluma-design-mcp?label=npm&color=FF6A2B)](https://www.npmjs.com/package/shotluma-design-mcp)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-stdio%20server-6366F1)](https://modelcontextprotocol.io)
[![CI](https://github.com/Aana11/shotluma-design-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/Aana11/shotluma-design-mcp/actions/workflows/ci.yml)
[![ShotLuma Design score on Glama](https://glama.ai/mcp/servers/Aana11/shotluma-design-mcp/badges/score.svg)](https://glama.ai/mcp/servers/Aana11/shotluma-design-mcp)

[中文说明](README.zh-CN.md) · [Website](https://aana11.github.io/shotluma-design-mcp/) · [Install with AI](INSTALL.md) · [Gallery](https://aana11.github.io/shotluma-design-mcp/#gallery) · [Compatibility](docs/COMPATIBILITY.md) · [Reference](docs/REFERENCE.md)

<img src="docs/media/launch/social-preview.png" alt="ShotLuma Design launch artwork with two original app screens" width="100%">

<sub>ShotLuma export using fictional Focus Flow screenshots. <a href="marketing/screenshots/README.md">Six layouts and full-size PNGs</a> · <a href="https://aana11.github.io/shotluma-design-mcp/#studio">Watch the 23-second Studio recording</a></sub>

</div>

## Quick start

Use Node.js 20.10 or newer and a Chromium-based browser. To connect ShotLuma directly to Codex CLI:

```bash
npx -y shotluma-design-mcp@0.5.0 setup
codex mcp add shotluma-design -- npx -y shotluma-design-mcp@0.5.0 serve
```

Start a new conversation and ask for a few designs using your own screenshots. For the plugin or another client, see [installation options](docs/INSTALL-CLIENTS.md). Use one connection method per client.

[Compare the original screenshot and export](https://aana11.github.io/shotluma-design-mcp/#proof-title) · [Star ShotLuma on GitHub](https://github.com/Aana11/shotluma-design-mcp) if it helps with your next launch.

## What it does

You have screenshots. You need store images, a launch banner or a post, in exact sizes and in a consistent style, and you don't want to spend an afternoon in a design tool.

Tell your AI assistant what you need. ShotLuma gives it a real design engine:

- **It designs around your screenshots.** Layout, typography, colors, device frames, backgrounds and decoration, in any size: 1290×2796 App Store, 1080×1350 posts, 1920×1080 banners or anything else.
- **It suggests a direction first.** For a new design with an open visual brief, the assistant renders three options and waits for your choice or explicit delegation before export.
- **It checks its own work.** Real measurements in a headless browser catch clipped text, overlaps, missing fonts and low contrast, and the assistant fixes them before export.
- **You get files you can keep editing.** Exact-size PNGs, a ZIP, and a project folder (`design.json` + assets) you can reopen and change later.

It works with **Claude Code, Codex, ZCode, DeepSeek Harness, Cursor, OpenCode, VS Code / GitHub Copilot** and any other client that runs local MCP servers. It needs no account, no API key and no cloud service.

## Compare design options before export

The interactive workflow ships in [0.5.0](https://github.com/Aana11/shotluma-design-mcp/releases/tag/v0.5.0).

> Make a portrait promo with all three screenshots in one image.

With an open visual brief, the assistant imports the originals and renders three different options on the same canvas. Compare the sizing, layout, text and mood, then say **“Use B,” “Mix A’s composition with C’s art direction,”** or **“Can I see more styles?”** If you want the assistant to decide, say so.

Say **“Open ShotLuma Studio”** to compare and adjust the options in your browser. Studio runs locally. You can keep working in chat, and a manual link is available if the browser launcher fails. In Studio, confirm a direction, use **Continue with AI**, then send **“Continue”** in chat. The assistant keeps the chosen editable layers, refines them and exports the exact-size PNG after validation.

![Three real candidate previews of a fictional notes app](docs/media/workflow/comparison.jpg)

The options above use an even row, an asymmetric main screen, and a floating arrangement. In Studio, open **Device layouts** to change the arrangement, main screenshot, relative size or spacing while keeping the art direction. [Compare twelve real layouts](docs/media/workflow/devices-portrait.jpg) · [3:4 examples](docs/media/workflow/devices-3x4.jpg)

Examples of visual styles: [Minimal](src/style/thumbnails/style-minimal.jpg), [Premium](src/style/thumbnails/style-premium.jpg), [Editorial](src/style/thumbnails/style-editorial.jpg), [Soft](src/style/thumbnails/style-soft.jpg), [Tech](src/style/thumbnails/style-tech.jpg), [Playful](src/style/thumbnails/style-playful.jpg), [Bold](src/style/thumbnails/style-bold.jpg). [Studio guide](docs/STUDIO.md) · [Workflow demo and test results](docs/ACCEPTANCE-0.5.md)

## Your screenshots stay real

AI image generators redraw your app. Text gets garbled, numbers change, and UI turns into something that looks like your product but isn't. ShotLuma never generates pixels for your screenshots.

| | AI image generation | ShotLuma |
|---|---|---|
| Screenshot pixels | Redrawn by a model | The original file, placed as a protected layer |
| Text and numbers in the UI | Often wrong or garbled | Exactly what you captured |
| Proof | None | Checked before every export (below) |
| Output | A flat picture | Exact-size PNG + editable project |
| Where it runs | Usually a cloud service | Your computer |

What ShotLuma guarantees, and what it does not claim:

- **Bytes:** imported files are copied byte-for-byte and verified by SHA-256.
- **Nothing painted over:** before export, each screenshot is rendered alone and compared pixel by pixel with the final image. If any opaque pixel differs (another layer, even a shadow, on top of it), the export is refused.
- **1:1 placement:** at native size the exported pixels are **identical** to the source (0 of 369,600 pixels differ in the test below).
- **Scaled or rounded:** when a screenshot is scaled down it is *resampled*, the same as in any image viewer. That is not pixel-identical and ShotLuma does not claim it is. Rounded device corners cut the corner pixels, and only when you allow it.
- **Rotation, perspective, cropping and covering** are refused unless you explicitly allow them, and your permission is recorded in the project.

<img src="docs/media/gallery/zoom-compare.jpg" alt="Detail of the original screenshot, a 1:1 export with zero differing pixels, and a scaled export that is resampled but not redrawn" width="100%">

## New in 0.4

- **Art directions, not templates.** Four combinable dimensions — visual style, composition, art direction (cinematic hero, floating layers, typography driven, product sculpture, feature focus, creative collage, future material, neo brutalism, continuous story, organic art) and presentation. Your assistant builds 2–4 genuinely different options for a page, you pick or mix them, and the series follows. [How it works](docs/ART-DIRECTION.md)
- **ShotLuma Studio.** An optional local workbench in your browser: compare options side by side, choose or mix, edit copy and colors, pick how screenshots sit in the device with zoomed real renders, leave notes, undo or restore any version, validate and export. [Studio guide](docs/STUDIO.md)
- **You always know what happened to your screenshots.** Every result says which display mode was asked for and which is drawn, who chose it and why, the corner radius, and whether anything was rotated, cropped, covered or resampled. A style choice is never permission to cut or tilt.

| Finance · three directions | Fitness · series | Reader (Chinese) · series |
|---|---|---|
| ![](docs/media/acceptance/finance-candidates.jpg) | ![](docs/media/acceptance/fitness-series.jpg) | ![](docs/media/acceptance/reader-series.jpg) |

Built from fictional MIT demo apps with no permissions granted; every screenshot verified unaltered. [Acceptance report](docs/ACCEPTANCE-0.4.md)

## Gallery

Eight designs made with the engine from the same app screenshots, each in a different style. Every case lists its prompt and verification results. The 番迹 screenshots are used here as README material only and are not distributed. [Open the gallery →](examples/gallery/README.md)

<table>
<tr>
<td width="33%"><img src="docs/media/gallery/01-minimal.jpg" alt="Minimal App Store hero"><br><b>Minimal</b> · App Store hero</td>
<td width="33%"><img src="docs/media/gallery/02-dark-premium.jpg" alt="Dark premium awards page"><br><b>Dark Premium</b> · rounded real-device screen</td>
<td width="33%"><img src="docs/media/gallery/06-playful.jpg" alt="Playful story with a tilted phone"><br><b>Playful</b> · story, tilted with permission</td>
</tr>
<tr>
<td><img src="docs/media/gallery/03-gradient.jpg" alt="Gradient social post"><br><b>Gradient</b> · 1080×1350 post</td>
<td><img src="docs/media/gallery/04-editorial.jpg" alt="Editorial news feature"><br><b>Editorial</b> · original rectangle</td>
<td><img src="docs/media/gallery/proof-1to1.jpg" alt="1:1 proof"><br><b>1:1 proof</b> · pixel-identical export</td>
</tr>
<tr>
<td colspan="3"><img src="docs/media/gallery/05-bento.jpg" alt="Bento overview banner"><br><b>Bento</b> · 1920×1080 overview banner</td>
</tr>
<tr>
<td colspan="3"><img src="docs/media/gallery/08-feature-launch.jpg" alt="Feature launch banner with callouts and a 1:1 magnifier"><br><b>Feature Launch</b> · callouts beside the screen and a 1:1 magnifier</td>
</tr>
<tr>
<td colspan="3"><img src="docs/media/gallery/07-app-store-collection.jpg" alt="Five-page App Store series"><br><b>App Store Collection</b> · five pages, one visual system</td>
</tr>
</table>

## Works with

| Client | How it connects | Status |
|---|---|---|
| **Claude Code** | Plugin (marketplace) | ✅ Real client test: install, connect, 14 tools, design and export, update, uninstall, reinstall |
| **Codex** | Plugin (marketplace) | ✅ Real client test with 0.2.0. For 0.3.0 the same command was checked at the protocol level |
| **ZCode** | Same plugin, via ZCode's Claude Code compatibility | ✅ Real client test: plugin validated, installed, 2 skills and the MCP server registered. Tool calls were checked at the protocol level |
| **DeepSeek Harness** | `dsh-mcp-client` stdio entry | ✅ Real client test: headless run called the tools |
| **VS Code / GitHub Copilot** | `code --add-mcp` or `mcp.json` | ⚙️ VS Code accepted the server. Copilot tool calls not tested |
| **Cursor**, **OpenCode** | `mcp.json` / `opencode.json` | 📄 Matches the official docs. The documented config was checked at the protocol level |
| Any MCP client with local stdio servers | `npx -y shotluma-design-mcp@0.5.0 serve` | 🔌 Protocol level |
| Web-only assistants (remote MCP only) | — | Not supported: ShotLuma is a local server |

What each status means, versions tested and evidence: [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md).

## Install

### Let your AI assistant install it

Paste this into your assistant (Claude Code, Codex, ZCode, Cursor, …):

```text
Install ShotLuma Design for me by following https://github.com/Aana11/shotluma-design-mcp/blob/main/INSTALL.md
Use the native plugin if this app supports one, otherwise add the MCP server. Ask me before
changing any setting, granting folder access or downloading a browser, then run the test render.
```

[INSTALL.md](INSTALL.md) tells the assistant how to detect your app, check Node.js and the browser, avoid duplicate setups, and verify everything with a test render.

### Install it yourself

You need [Node.js](https://nodejs.org) 20.10 or newer. Then:

<details open>
<summary><b>Claude Code</b></summary>

```bash
claude plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable
claude plugin install shotluma-design@shotluma
```
</details>

<details>
<summary><b>Codex</b></summary>

```bash
codex plugin marketplace add Aana11/shotluma-design-mcp --ref stable
codex plugin add shotluma-design@shotluma
```
</details>

<details>
<summary><b>ZCode</b></summary>

Plugin Marketplace → **Add → Add plugin marketplace** → `Aana11/shotluma-design-mcp`, then install **ShotLuma Design**. ZCode reads the Claude Code plugin directly.
</details>

<details>
<summary><b>DeepSeek Harness, Cursor, OpenCode, VS Code / Copilot, other clients</b></summary>

All of them run the same command, `npx -y shotluma-design-mcp@0.5.0 serve`. The config snippet for each one is in [docs/INSTALL-CLIENTS.md](docs/INSTALL-CLIENTS.md).
</details>

Then ask: *"Set up ShotLuma Design and run a test render."* The first start downloads the engine once (about 30 MB, 10–40 seconds). To get that out of the way first, run:

```bash
npx -y shotluma-design-mcp@0.5.0 setup
```

## Try it

> Use the screenshots in `Documents/ShotLuma/shots` to make five 1290×2796 App Store images. Suggest a few styles first and show me quick previews. Keep the screenshots exactly as they are.

> 用 `文档/ShotLuma/shots` 里的截图做一张 1920×1080 的发布横幅：深色背景、左侧大标题、右侧手机，旁边加两个功能标注。

> Make a 1080×1350 Instagram post from these two screenshots. You decide the style, just generate it.

> Open the project from last week, change the headline on page 3 and export again.

More prompts, and the exact prompt behind each gallery case: [examples/gallery](examples/gallery/README.md).

## Update, privacy and FAQ

- **Update:** Claude Code `claude plugin marketplace update shotluma` then `claude plugin update shotluma-design@shotluma`. Codex `codex plugin marketplace upgrade shotluma`. For other clients, change the pinned version in the config. Updates never touch your projects. [All clients →](docs/INSTALL-CLIENTS.md#update-and-uninstall)
- **Uninstall:** removes the plugin or server, never your projects, exports or `Documents/ShotLuma`.
- **Privacy:** ShotLuma reads and writes only in folders you allow (your project folder, `Documents/ShotLuma`, folders you grant) and sends nothing anywhere. It opens a port only while you use Studio, and only on your own computer (127.0.0.1). [Privacy](docs/PRIVACY.md) Your assistant's AI model may be remote, so ShotLuma returns no images to it unless you ask, and full screenshots only with your consent.
- **Which version am I on?** Ask *"which ShotLuma version is running?"*

<details>
<summary><b>FAQ</b></summary>

**Does it use an image model?** No. Your assistant decides the design. ShotLuma renders it deterministically in a headless browser, the same way every time.

**Can I tilt the phone, crop a screenshot or put text over it?** Yes, if you say so. These changes are blocked by default. When you ask for one, the assistant records your permission with your words in the project.

**Can I use my brand fonts and colors?** Yes: import font files, or give a brand file (`examples/brand.example.json`). The style library sets no brand colors or fonts of its own.

**Is there a default style?** No. Styles are suggestions. The assistant derives colors and type from your product and request, and saves the agreed direction in the project.

**The tools don't show up / the first start timed out.** Run `npx -y shotluma-design-mcp@0.5.0 setup` once and start a new session. More fixes in [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).
</details>

## For developers

- [Reference](docs/REFERENCE.md): MCP tools, project format, protection model, CLI, configuration, file locations
- [Client setup](docs/INSTALL-CLIENTS.md) · [Compatibility](docs/COMPATIBILITY.md) · [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Registries and directories](docs/REGISTRY.md): MCP Registry `server.json`, Glama, Smithery, PulseMCP
- [Release process](docs/RELEASING.md) · [Test report](docs/TEST_REPORT.md) · [Changelog](CHANGELOG.md)
- [`llms.txt`](llms.txt) for AI agents

```bash
git clone https://github.com/Aana11/shotluma-design-mcp.git && cd shotluma-design-mcp
npm ci && npm run build
npm test && npm run check:version && npm run check:plugin && npm run test:package
npm run gallery        # rebuild the gallery with the engine
```

## License and credits

MIT, see [LICENSE](LICENSE). The README images rendered from 番迹 screenshots are **not** MIT: see [ASSET_LICENSES.md](ASSET_LICENSES.md#fanji-readme-images).

ShotLuma Design is an independent derivative of [Shotluma](https://github.com/realZachi/shotluma) (MIT) and is not an official Shotluma product. Upstream attribution is in [NOTICE](NOTICE). Bundled dependency licenses ship in the npm package as `dist/THIRD_PARTY_LICENSES.txt`.
