<div align="center">

<img src="plugins/shotluma-design/assets/logo.png" width="96" alt="ShotLuma Design 标志">

# ShotLuma Design

### 用真实的 App 截图制作精美宣传图。

制作应用商店图、设备样机和发布海报，原有界面无需重绘。ShotLuma 在你的电脑上运行，每份设计都可以继续编辑。

[![npm](https://img.shields.io/npm/v/shotluma-design-mcp?label=npm&color=FF6A2B)](https://www.npmjs.com/package/shotluma-design-mcp)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-stdio%20server-6366F1)](https://modelcontextprotocol.io)
[![CI](https://github.com/Aana11/shotluma-design-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/Aana11/shotluma-design-mcp/actions/workflows/ci.yml)
[![ShotLuma Design 的 Glama 评分](https://glama.ai/mcp/servers/Aana11/shotluma-design-mcp/badges/score.svg)](https://glama.ai/mcp/servers/Aana11/shotluma-design-mcp)

[English](README.md) · [官网](https://aana11.github.io/shotluma-design-mcp/zh/) · [让 AI 帮你安装](INSTALL.md) · [案例库](https://aana11.github.io/shotluma-design-mcp/zh/#gallery) · [兼容性](docs/COMPATIBILITY.md) · [参考文档](docs/REFERENCE.md)

<img src="docs/media/launch/social-preview.png" alt="使用两个原始应用界面的 ShotLuma Design 发布宣传图" width="100%">

<sub>ShotLuma 使用虚构应用 Focus Flow 的原始截图导出。<a href="marketing/screenshots/README.md">六种构图与完整尺寸 PNG</a> · <a href="https://aana11.github.io/shotluma-design-mcp/zh/#studio">观看 23 秒 Studio 实录</a></sub>

</div>

## 快速上手

需要 Node.js 20.10 或更高版本，以及 Chromium 系浏览器。通过命令行直接接入 Codex：

```bash
npx -y shotluma-design-mcp@0.5.0 setup
codex mcp add shotluma-design -- npx -y shotluma-design-mcp@0.5.0 serve
```

打开新会话，让助手用你的截图生成几套宣传图。安装插件或接入其他客户端可查看[安装方式](docs/INSTALL-CLIENTS.md)。每个客户端选择一种接入方式即可。

[对比原始截图与导出图](https://aana11.github.io/shotluma-design-mcp/zh/#proof-title) · 如果它帮到了你的发布，[欢迎在 GitHub 加星](https://github.com/Aana11/shotluma-design-mcp)。

## 它能做什么

手里有截图，需要应用商店图、发布横幅或社交帖子，要求尺寸精确、风格统一，又不想在设计软件里耗一个下午？

把需求告诉你的 AI 助手。ShotLuma 给它一套真正的设计引擎：

- **围绕截图做设计**：版式、字体、配色、设备外框、背景和装饰，任意尺寸：1290×2796 应用商店、1080×1350 帖子、1920×1080 横幅，或任何你需要的尺寸。
- **先给方向，再动手**：新项目还没定视觉方向时，助手会渲染三种方案，等你选择或明确委托后再导出。
- **自己检查自己**：在无头浏览器里真实测量，发现文字溢出、重叠、缺字体、对比度不足，导出前先修好。
- **成品可以继续改**：精确尺寸的 PNG、ZIP，以及可重新打开修改的项目文件夹（`design.json` + 素材）。

支持 **Claude Code、Codex、ZCode、DeepSeek Harness、Cursor、OpenCode、VS Code / GitHub Copilot**，以及其他能运行本地 MCP 服务器的客户端。不需要账号、不需要 API Key、不依赖云服务。

## 比较设计方案，再导出成品

交互式工作流已随 [0.5.0](https://github.com/Aana11/shotluma-design-mcp/releases/tag/v0.5.0) 发布。

> 帮我做一张竖屏宣传图，三张真机截图都放在同一张图里。

如果还没定视觉方向，助手会导入原图，在相同画布上渲染三张不同方案。你可以说 **“用 B”**、**“混合 A 的构图和 C 的艺术方向”**、**“还有哪些风格？”**，也可以直接说 **“你来决定”**。

说 **“打开 ShotLuma Studio”**，就能在本机浏览器里并排比较、修改和确认。也可以全程在聊天里选，浏览器启动失败时可手动打开链接。在 Studio 确认后，点 **交给 AI 继续**，再回到聊天发送 **“继续”**。助手会沿用所选方案的可编辑图层，精修并验证后，导出指定尺寸的 PNG。

![用虚构笔记应用截图渲染的三张真实候选预览](docs/media/workflow/comparison.jpg)

上方三案分别采用等距阵列、非对称主图和悬浮空间。在 Studio 打开 **设备布局**，可以保留艺术方向，单独调整摆放、主图、相对大小与间距。[十二种布局实渲染](docs/media/workflow/devices-portrait.jpg) · [3:4 画布示例](docs/media/workflow/devices-3x4.jpg)

查看风格示例：[极简](src/style/thumbnails/style-minimal.jpg)、[高端质感](src/style/thumbnails/style-premium.jpg)、[编辑排版](src/style/thumbnails/style-editorial.jpg)、[柔和自然](src/style/thumbnails/style-soft.jpg)、[科技未来](src/style/thumbnails/style-tech.jpg)、[活力创意](src/style/thumbnails/style-playful.jpg)、[大胆视觉](src/style/thumbnails/style-bold.jpg)。[Studio 指南](docs/STUDIO.md) · [演示和测试结果](docs/ACCEPTANCE-0.5.md)

## 截图保持真实

AI 生图会重新画一遍你的 App：文字变乱码、数字被改掉、界面"看起来像"却已经不是你的产品。ShotLuma 从不为截图生成像素。

| | AI 生图 | ShotLuma |
|---|---|---|
| 截图像素 | 由模型重新绘制 | 原始文件，作为受保护图层放置 |
| 界面中的文字和数字 | 经常出错或乱码 | 与你截取的完全一致 |
| 证明 | 无 | 每次导出前都会检查（见下图） |
| 输出 | 一张扁平图片 | 精确尺寸 PNG + 可编辑项目 |
| 运行位置 | 通常在云端 | 你的电脑 |

ShotLuma 保证什么、不声称什么：

- **字节不变**：导入时逐字节复制，并用 SHA-256 校验。
- **没有东西盖在截图上**：导出前把每张截图单独渲染，与最终成品逐像素比对。只要有一个不透明像素不同（哪怕只是阴影落在截图上），就拒绝导出。
- **1:1 放置**：按原始尺寸放置时，导出像素与原图**完全相同**（下图测试中 369,600 个像素差异为 0）。
- **缩放或圆角**：截图缩小时会被*重新采样*，和任何看图软件一样。这不是像素完全一致，ShotLuma 也不会这样声称。真实设备圆角会裁掉四角的像素，并且只在你允许时使用。
- **旋转、透视、裁切、遮挡**：默认全部拒绝，除非你明确允许；你的授权原话会记录在项目里。

<img src="docs/media/gallery/zoom-compare.jpg" alt="原始截图局部、差异为零的 1:1 导出、重新采样但未重绘的缩放导出" width="100%">

## 0.4 新功能

- **艺术方向，而不是模板。** 四个可自由组合的维度：视觉风格、构图、艺术方向（电影感主视觉、悬浮层次、文字主导、产品雕塑、功能聚焦、创意拼贴、未来材质、新粗野主义、连续叙事、有机艺术）和产品展示方式。助手会为同一页面生成 2–4 套构图与表达真正不同的方案，由你选择或混合，后续页面自动沿用。[说明](docs/ART-DIRECTION.md)
- **ShotLuma Studio。** 可选的本地浏览器工作台（中文界面，可切换英文）：并排比较方案、选定或混合、修改文案与颜色、用真实渲染的局部放大图选择截图展示方式、给助手留言、撤销或恢复任意版本、验证并导出。[使用说明](docs/STUDIO.md)
- **截图处理完全透明。** 每次结果都会说明请求的展示方式与实际生效的方式、由谁选择及理由、圆角半径，以及是否发生旋转、裁切、遮挡或重采样。选择某种风格绝不等于授权裁切或旋转截图。

| 金融 · 三套方向 | 健身 · 系列 | 阅读（中文）· 系列 |
|---|---|---|
| ![](docs/media/acceptance/finance-candidates.jpg) | ![](docs/media/acceptance/fitness-series.jpg) | ![](docs/media/acceptance/reader-series.jpg) |

使用虚构的 MIT 演示应用截图生成，未授予任何截图处理权限，所有截图均验证为原样。[验收报告](docs/ACCEPTANCE-0.4.md)

## 案例库

用同一组 App 截图、由引擎实际生成的八组不同风格设计。每组都列出生成提示词和验证结果。番迹截图仅作为 README 展示素材，不随仓库分发。[打开案例库 →](examples/gallery/README.md)

<table>
<tr>
<td width="33%"><img src="docs/media/gallery/01-minimal.jpg" alt="极简应用商店首图"><br><b>极简</b> · 应用商店首图</td>
<td width="33%"><img src="docs/media/gallery/02-dark-premium.jpg" alt="暗色高级年鉴页"><br><b>暗色高级</b> · 真实设备圆角屏幕</td>
<td width="33%"><img src="docs/media/gallery/06-playful.jpg" alt="倾斜手机的活泼快拍"><br><b>活力创意</b> · 经授权倾斜的竖版快拍</td>
</tr>
<tr>
<td><img src="docs/media/gallery/03-gradient.jpg" alt="渐变社交帖子"><br><b>渐变</b> · 1080×1350 帖子</td>
<td><img src="docs/media/gallery/04-editorial.jpg" alt="编辑排版资讯图"><br><b>编辑排版</b> · 原始矩形展示</td>
<td><img src="docs/media/gallery/proof-1to1.jpg" alt="1:1 证明"><br><b>1:1 证明</b> · 像素完全一致的导出</td>
</tr>
<tr>
<td colspan="3"><img src="docs/media/gallery/05-bento.jpg" alt="Bento 功能概览横幅"><br><b>Bento 便当格</b> · 1920×1080 功能概览横幅</td>
</tr>
<tr>
<td colspan="3"><img src="docs/media/gallery/08-feature-launch.jpg" alt="带标注和 1:1 放大镜的新功能横幅"><br><b>新功能发布</b> · 屏幕旁的功能标注与 1:1 放大镜</td>
</tr>
<tr>
<td colspan="3"><img src="docs/media/gallery/07-app-store-collection.jpg" alt="五页应用商店系列"><br><b>应用商店套图</b> · 五页，同一套视觉系统</td>
</tr>
</table>

## 支持的 AI 框架

| 客户端 | 接入方式 | 状态 |
|---|---|---|
| **Claude Code** | 插件（插件市场） | ✅ 真实客户端测试：安装、连接、14 个工具、设计与导出、更新、卸载、重装 |
| **Codex** | 插件（插件市场） | ✅ 0.2.0 已做真实客户端测试；0.3.0 同一启动命令已做协议级测试 |
| **ZCode** | 同一插件，通过 ZCode 的 Claude Code 兼容 | ✅ 真实客户端测试：插件校验、安装、2 个技能与 MCP 服务器注册；工具调用为协议级测试 |
| **DeepSeek Harness** | `dsh-mcp-client` stdio 条目 | ✅ 真实客户端测试：headless 运行中实际调用了工具 |
| **VS Code / GitHub Copilot** | `code --add-mcp` 或 `mcp.json` | ⚙️ VS Code 已接受该服务器；Copilot 工具调用未测试 |
| **Cursor**、**OpenCode** | `mcp.json` / `opencode.json` | 📄 符合官方文档；文档中的配置已做协议级测试 |
| 任何支持本地 stdio 服务器的 MCP 客户端 | `npx -y shotluma-design-mcp@0.5.0 serve` | 🔌 协议级 |
| 只能连接远程 MCP 的网页版助手 | — | 不支持：ShotLuma 是本地服务器 |

各状态的含义、测试版本和证据见 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)。

## 安装

### 让 AI 助手帮你安装

把下面这段粘贴给你的助手（Claude Code、Codex、ZCode、Cursor……）：

```text
请按照 https://github.com/Aana11/shotluma-design-mcp/blob/main/INSTALL.md 为我安装 ShotLuma Design。
当前应用支持原生插件就用插件，否则添加 MCP 服务器。修改任何设置、授权文件夹访问或下载浏览器之前先问我，
最后运行一次测试渲染。
```

[INSTALL.md](INSTALL.md) 会告诉助手如何识别你的应用、检查 Node.js 和浏览器、避免重复安装，并用测试渲染验证。

### 手动安装

需要 [Node.js](https://nodejs.org) 20.10 或更高版本。然后：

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

插件市场 → **添加 → 添加插件市场** → 输入 `Aana11/shotluma-design-mcp`，然后安装 **ShotLuma Design**。ZCode 可以直接读取 Claude Code 插件。
</details>

<details>
<summary><b>DeepSeek Harness、Cursor、OpenCode、VS Code / Copilot 及其他客户端</b></summary>

它们都运行同一条命令 `npx -y shotluma-design-mcp@0.5.0 serve`，各自的配置片段见 [docs/INSTALL-CLIENTS.md](docs/INSTALL-CLIENTS.md)。
</details>

然后说：*"设置 ShotLuma Design 并运行一次测试渲染。"* 首次启动会下载一次引擎（约 30 MB，10–40 秒）。想提前完成这一步，可以先运行：

```bash
npx -y shotluma-design-mcp@0.5.0 setup
```

## 试试这些说法

> 用 `文档/ShotLuma/shots` 里的截图做五张 1290×2796 的应用商店图。先推荐几种风格并给我看快速预览，截图保持原样。

> 用这两张截图做一张 1080×1350 的小红书图片，风格你来定，直接生成。

> 用 `新番索引` 截图做一张 1920×1080 的发布横幅：深色背景、左侧大标题、右侧手机，旁边加两个功能标注。

> 打开上周的项目，把第 3 页的标题改一下，重新导出。

更多提示词以及每个案例背后的原始提示词见[案例库](examples/gallery/README.md)。

## 更新、隐私与常见问题

- **更新**：Claude Code 运行 `claude plugin marketplace update shotluma`，再运行 `claude plugin update shotluma-design@shotluma`；Codex 运行 `codex plugin marketplace upgrade shotluma`；其他客户端修改配置中固定的版本号即可。更新不会碰你的项目。[全部客户端 →](docs/INSTALL-CLIENTS.md#update-and-uninstall)
- **卸载**：只移除插件或服务器，不会删除你的项目、导出文件或 `Documents/ShotLuma`。
- **隐私**：ShotLuma 只读写你允许的文件夹（当前项目、`Documents/ShotLuma`、你授权的文件夹），不上传任何内容。只有在你使用 Studio 时才会开放端口，且仅限本机（127.0.0.1）。[隐私说明](docs/PRIVACY.md)助手使用的 AI 模型可能在云端，所以 ShotLuma 默认不把图片返回给它；完整截图只有在你同意时才会返回。
- **我在用哪个版本？** 问助手*"现在运行的 ShotLuma 是哪个版本？"*

<details>
<summary><b>常见问题</b></summary>

**用了生图模型吗？** 没有。设计由你的助手决定，ShotLuma 在无头浏览器里确定性地渲染，每次结果都一样。

**可以把手机倾斜、裁切截图、在截图上放文字吗？** 可以，前提是你明确提出。这些效果默认被拦截；你提出后，助手会把你的原话作为授权记录在项目里。

**可以用品牌字体和颜色吗？** 可以：导入字体文件，或提供品牌文件（`examples/brand.example.json`）。风格库本身不设定任何品牌颜色或字体。

**有默认风格吗？** 没有。风格只是建议，颜色和字体由助手根据你的产品和需求推导，确定后的方向保存在项目中。

**工具没出现 / 首次启动超时？** 运行一次 `npx -y shotluma-design-mcp@0.5.0 setup`，然后新开会话。更多见 [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)。
</details>

## 开发者

- [参考文档](docs/REFERENCE.md)：MCP 工具、项目格式、保护机制、CLI、配置、文件位置
- [各客户端配置](docs/INSTALL-CLIENTS.md) · [兼容性](docs/COMPATIBILITY.md) · [故障排查](docs/TROUBLESHOOTING.md)
- [Registry 与目录](docs/REGISTRY.md)：MCP Registry `server.json`、Glama、Smithery、PulseMCP
- [发布流程](docs/RELEASING.md) · [测试报告](docs/TEST_REPORT.md) · [更新日志](CHANGELOG.md)
- 给 AI 代理看的 [`llms.txt`](llms.txt)

```bash
git clone https://github.com/Aana11/shotluma-design-mcp.git && cd shotluma-design-mcp
npm ci && npm run build
npm test && npm run check:version && npm run check:plugin && npm run test:package
npm run gallery        # 用引擎重新生成案例库
```

## 许可证与致谢

MIT，见 [LICENSE](LICENSE)。由番迹截图渲染的 README 展示图片**不**适用 MIT，见 [ASSET_LICENSES.md](ASSET_LICENSES.md#fanji-readme-images)。

ShotLuma Design 是 [Shotluma](https://github.com/realZachi/shotluma)（MIT）的独立衍生项目，不是 Shotluma 官方产品。上游署名见 [NOTICE](NOTICE)；打包依赖的许可证随 npm 包附带于 `dist/THIRD_PARTY_LICENSES.txt`。
