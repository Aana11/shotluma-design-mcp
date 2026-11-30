# ShotLuma Design

[English](README.md)

**ShotLuma Design 在你自己的电脑上把截图做成成品设计图。** 让 AI 助手制作应用商店截图、产品介绍图、社交媒体图或设备样机：设计决策由 AI 做出，ShotLuma 负责排版合成、渲染、检查，并导出精确尺寸的 PNG/ZIP 和可再次编辑的设计工程。

- **截图保持原样**：截图里的每个像素、文字和界面元素都原样保留——不重绘、不做生成式重建、不拉伸、不裁剪。导出前引擎会逐像素校验。
- **本地运行**：在本机无头浏览器中渲染。无需账号、API Key 或云服务，无遥测。
- **可再编辑**：每个设计就是一个普通文件夹（`design.json` + 素材），可以随时重新打开、修改、再次导出。
- **不绑定风格**：没有内置品牌或主题，视觉风格来自你的需求、品牌文件和产品本身。

可以作为 **Codex 插件**、**Claude Code 插件**使用，也可以作为**独立 MCP Server** 接入任何支持 MCP 的客户端。

![示例](docs/showcase-sheet.png)

> 本项目是 [Shotluma](https://github.com/realZachi/shotluma)（MIT）的独立衍生作品，并非 Shotluma 官方产品，详见 [NOTICE](NOTICE)。

---

## 安装

只需要 **[Node.js](https://nodejs.org) 20.10 或更高版本**。其余全部自动完成：插件首次使用时自动下载引擎，并自动查找或下载浏览器。

### Codex

```bash
codex plugin marketplace add Aana11/shotluma-design-mcp --ref stable
```

然后在 Codex 的插件目录中选择 **ShotLuma** 市场，安装 **ShotLuma Design**；也可以在终端中安装：

```bash
codex plugin add shotluma-design@shotluma
```

新建对话，输入：“安装并检查 ShotLuma Design，做一次测试渲染”。

### Claude Code

在 Claude Code 中输入：

```
/plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable
/plugin install shotluma-design@shotluma
```

或在终端中：

```bash
claude plugin marketplace add https://github.com/Aana11/shotluma-design-mcp.git#stable
claude plugin install shotluma-design@shotluma
```

重启 Claude Code 或新建会话后，输入：“安装并检查 ShotLuma Design，做一次测试渲染”。

`#stable`（Claude Code）和 `--ref stable`（Codex）只跟随经过测试的正式版本。想试用预发布版本请用 `beta`；想固定在某个版本请用标签，例如 `v0.2.0`。

### 首次运行

首次启动会把引擎包（约 30 MB）下载到 npm 缓存，通常需要 10–30 秒，每个版本只下载一次。随后插件自带的 **shotluma-setup** Skill 会：

1. 检查 Node.js；
2. 复用已安装的 Chrome / Edge / Chromium，否则下载一次 Chromium（约 150 MB，所有版本共用）；
3. 创建设计工作目录 `文档/ShotLuma`（`Documents/ShotLuma`）；
4. 渲染并导出一张测试图；
5. 检查字体，包括中日韩字体。

每次下载或执行命令前，助手都会照常请求你的确认。你也可以自己运行：

```bash
npx -y shotluma-design-mcp@0.2.0 setup
```

如果第一次启动时提示 ShotLuma 服务**连接超时**（网络较慢），先运行一次上面的命令，然后重新连接：Claude Code 中输入 `/mcp`，Codex 中新建会话。

**Codex：安装后的第一次对话可能看不到 ShotLuma 工具。** Codex 在后台启动引擎，首次启动需要下载（10–30 秒），在此之前给出的回复会说工具不可用。新建一次对话即可，或先运行上面的 setup 命令。之后每次启动约 2 秒。

### 开始使用

> 用 `文档/ShotLuma/shots` 里的三张截图，做三张 1290×2796 的应用商店宣传图，风格简洁安静。截图保持原样，先给我看布局，再导出 PNG。

ShotLuma 可以读写当前项目文件夹、`Documents/ShotLuma`，以及你授权的文件夹。授权其他文件夹：

```bash
npx -y shotluma-design-mcp@0.2.0 allow "D:\设计\春季活动"
```

## 更新

| 客户端 | 操作 |
|---|---|
| Codex | `codex plugin marketplace upgrade shotluma`，如插件目录提示有更新，再更新 ShotLuma Design |
| Claude Code | `/plugin marketplace update shotluma`，然后 `/plugin update shotluma-design@shotluma`（或 `claude plugin update shotluma-design@shotluma`），再重启 |

更新只是把插件切换到新的、锁定的引擎版本。设计工程、导出文件、已授权的文件夹和浏览器缓存都不受影响，也不会重新下载浏览器。可以问助手“当前运行的 ShotLuma 是哪个版本？”（`get_server_info`）。

**回退或锁定版本**：移除市场后用标签重新添加，例如 Codex 用 `--ref v0.2.0`，Claude Code 用 `…shotluma-design-mcp.git#v0.2.0`。如果旧版引擎打开新版保存的工程，会提示 `SCHEMA_TOO_NEW`，请更新插件，不要手动修改 `design.json`。

## 卸载

| 客户端 | 操作 |
|---|---|
| Codex | 在插件目录中卸载 ShotLuma Design，或运行 `codex plugin remove shotluma-design@shotluma`，然后 `codex plugin marketplace remove shotluma` |
| Claude Code | `/plugin uninstall shotluma-design@shotluma`（或 `claude plugin uninstall …`），然后 `/plugin marketplace remove shotluma` |

卸载只移除插件及其工具，**不会**删除你的设计工程、导出文件、导入的截图或 `Documents/ShotLuma`。如需彻底清理，可删除用户配置目录（见[文件位置](docs/REFERENCE.md#file-locations)）；若没有其他工具使用，也可以删除 `ms-playwright` 浏览器缓存。重新安装后，已有工程可以继续使用。

## 系统要求

| | |
|---|---|
| Node.js | 20.10 或更高（`node --version`） |
| 浏览器 | 已安装的 Chrome / Edge / Chromium，或由 setup 下载的 Chromium |
| 操作系统 | Windows、macOS、Linux（x64、arm64，需 Node、sharp、Chromium 支持）。见[兼容性](#兼容性) |
| 磁盘 | 引擎约 30 MB（npm 缓存）；如需下载 Chromium 另需约 150 MB |
| 网络 | 仅首次下载引擎和 Chromium 时需要，之后可离线使用 |
| 字体 | 系统字体或导入的字体文件。中日韩文字需要相应字体（如微软雅黑、苹方、Noto Sans CJK） |

## 独立 MCP Server（任意客户端）

引擎以 [`shotluma-design-mcp`](https://www.npmjs.com/package/shotluma-design-mcp) 发布在 npm，使用 stdio 传输 MCP：

```json
{
  "mcpServers": {
    "shotluma-design": {
      "command": "npx",
      "args": ["-y", "shotluma-design-mcp@0.2.0"]
    }
  }
}
```

- 建议如上锁定具体版本；也可用 `@latest`（正式版）或 `@beta`（预发布）。
- 在 args 中加入 `"--allow", "/path/to/folder"` 可直接授权文件夹。
- Windows 上无法直接启动 `npx` 的客户端请改用 `"command": "cmd", "args": ["/c", "npx", "-y", "shotluma-design-mcp@0.2.0"]`。
- Codex `config.toml` 写法：`[mcp_servers.shotluma-design]`，`command = "npx"`，`args = ["-y", "shotluma-design-mcp@0.2.0"]`，`startup_timeout_sec = 180`。
- 不要同时配置独立 Server 和插件，否则每个工具都会出现两次。

## 常见问题

| 现象 | 解决办法 |
|---|---|
| 看不到 ShotLuma 工具 | 安装后需新建会话（Codex 的第一次对话可能在引擎下载完成前就已开始）；确认 `node --version` ≥ 20.10；让助手运行 shotluma-setup Skill |
| 首次启动连接超时 | 运行一次 `npx -y shotluma-design-mcp@0.2.0 setup`，然后重新连接（Claude Code 用 `/mcp`，Codex 新建会话） |
| `BROWSER_NOT_FOUND` | 运行 `setup`（会下载 Chromium），或安装 Chrome/Edge，或设置 `SHOTLUMA_BROWSER_PATH` |
| Linux 浏览器无法启动 | `sudo npx playwright-core install-deps chromium` 安装 Chromium 所需系统库 |
| `PATH_NOT_ALLOWED` | 把文件放到 `Documents/ShotLuma` 或当前项目中，或运行 `allow "<文件夹>"` 后新建会话 |
| 中日韩文字显示方框或字体不对 | 安装 CJK 字体，或把字体文件导入工程（`purpose: "font"`） |
| 工具重复出现 | 删除客户端 MCP 配置中独立的 `shotluma-design` 条目，只保留插件 |
| 其他问题 | `npx -y shotluma-design-mcp@0.2.0 doctor` 会输出完整诊断，提交 [Issue](https://github.com/Aana11/shotluma-design-mcp/issues) 时请附上 |

更多错误码见[参考文档](docs/REFERENCE.md)（英文）。

## 文件访问与隐私

- ShotLuma **只**读写已授权的文件夹：助手当前工作的文件夹、`Documents/ShotLuma`、通过 `allow` 授权的文件夹，以及客户端声明的根目录。默认不会获得整个磁盘或用户主目录的权限，指向授权范围之外的链接会被拒绝。
- 导入的文件会被**复制**进工程，原始文件不会被修改。
- 引擎不开放网络端口，也不向任何地方发送数据。只有 npm（下载引擎）和 setup（下载 Chromium）会联网。
- **AI 模型不一定在本地。** 除非明确要求，ShotLuma 不返回图像内容；未遮罩的完整预览只有在你明确同意后才会返回，因为助手可能把图片发送给远程模型。
- 插件更新和卸载不会删除你的工程、导出文件或设置，见[文件位置](docs/REFERENCE.md#file-locations)。

## 版本与兼容性

ShotLuma 遵循[语义化版本](https://semver.org/lang/zh-CN/)：**主版本**＝不兼容变更，**次版本**＝新增兼容功能，**修订版本**＝兼容修复，`-beta.N`＝预发布。插件、npm 引擎、市场条目和 GitHub Release 始终使用同一个版本号；插件始终运行与其一同发布的那个引擎版本，绝不会隐式使用“最新版”。

| 引擎 | 工程格式（`schemaVersion`） | Node.js |
|---|---|---|
| 0.1.x – 0.2.x | 1 | ≥ 20.10 |

新版引擎可以打开旧工程；旧版引擎遇到新工程会以 `SCHEMA_TOO_NEW` 拒绝，而不会损坏工程。详见 [CHANGELOG](CHANGELOG.md)。

### 兼容性

| 平台 | 状态 |
|---|---|
| Windows 11 x64、Node 24、Codex CLI 0.167 | 已用正式发布的 0.2.0 实测：从 GitHub `stable` 添加市场、安装插件、调用 MCP 工具、渲染并导出 PNG（见[测试报告](docs/TEST_REPORT.md)） |
| Windows 11 x64、Node 24、Claude Code 2.1 | 已实测：用正式发布的 0.2.0 从 GitHub `stable` 安装；在本地发布演练中完成安装、更新、卸载、重装，MCP、渲染与导出 |
| Linux x64（Node 20、22）、macOS arm64、Windows x64（CI） | 由 CI 矩阵覆盖：单元、渲染保真、MCP stdio、npm 包干净安装并导出 PNG；未人工验证 |
| macOS x64、Linux arm64 | 预计可用（Node、sharp、Chromium 均支持），未测试 |

## 开发者

- [参考文档](docs/REFERENCE.md)：工具、工程格式、保护机制、CLI、配置、文件位置
- [开发与发布流程](docs/RELEASING.md)：构建、测试、版本、发布、回退
- [测试报告](docs/TEST_REPORT.md)：验证内容与方法

```bash
git clone https://github.com/Aana11/shotluma-design-mcp.git && cd shotluma-design-mcp
npm ci && npm run build
npx playwright-core install chromium   # 已安装 Chrome/Edge 可跳过
npm test && npm run check:version && npm run check:plugin && npm run test:package
```

## 许可证

MIT。见 [LICENSE](LICENSE)、[NOTICE](NOTICE)（上游声明）、[ASSET_LICENSES.md](ASSET_LICENSES.md)，以及 npm 包中的 `dist/THIRD_PARTY_LICENSES.txt`（打包的第三方依赖）。
