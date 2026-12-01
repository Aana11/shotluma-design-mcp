# Privacy / 隐私说明

## English

- **Local only.** The engine runs on your computer. It reads and writes only folders you allowed (your project folder, `Documents/ShotLuma`, client roots, folders you granted). It sends no telemetry, fetches no remote configuration, and uploads nothing.
- **Network.** The MCP server talks to your assistant over stdio. It opens a network port only when you start ShotLuma Studio, and then only on `127.0.0.1` (your own computer), with a random port and a one-time key; the port closes when Studio stops. The headless renderer blocks every request except the project's own files.
- **Your screenshots.** Imported byte-for-byte and never re-encoded, redrawn or uploaded. Studio shows them to you in your own browser as renders; it loads nothing from the internet.
- **Your assistant's model may not be local.** ShotLuma returns no images to the assistant by default. Previews with protected screenshots replaced by placeholders are returned only on request; full images only with your explicit consent, which is logged in the project.
- **What is stored, where.** All in the project folder: `design.json` (the design and an audit log of permissions and consents), `assets/` (your files), `previews/`, `exports/` (with a `shotluma-export-report.json`), and `.shotluma/` — version history snapshots, your Studio notes and choices (`collab.json`), backups made before a schema upgrade, and a short-lived lock file. Delete the folder to delete everything.

## 中文

- **仅在本机运行。** 引擎只读写你允许的文件夹（当前项目、`Documents/ShotLuma`、客户端根目录、你授权的文件夹）。不发送遥测、不拉取远程配置、不上传任何内容。
- **网络。** MCP 服务通过 stdio 与助手通信。只有在你启动 ShotLuma Studio 时才会监听端口，并且只监听 `127.0.0.1`（本机），使用随机端口和一次性密钥；Studio 停止后端口随即关闭。无头渲染器会拦截除项目自身文件以外的所有请求。
- **你的截图。** 按原始字节导入，绝不重新编码、重绘或上传。Studio 只在你自己的浏览器中以渲染结果展示它们，不从互联网加载任何资源。
- **助手使用的模型可能在云端。** ShotLuma 默认不向助手返回图片。仅在请求时返回用占位符遮挡受保护截图的预览；完整图片必须经你明确同意，同意记录会写入项目。
- **存储内容与位置。** 全部位于项目文件夹：`design.json`（设计及授权、同意的审计记录）、`assets/`（你的文件）、`previews/`、`exports/`（含 `shotluma-export-report.json`），以及 `.shotluma/`：版本历史快照、你在 Studio 中的备注与选择（`collab.json`）、结构升级前的备份和短暂存在的锁文件。删除项目文件夹即可删除全部数据。
