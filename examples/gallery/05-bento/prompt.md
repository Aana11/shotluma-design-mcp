# Bento — feature overview banner

Bento 便当格 — 功能概览横幅

Styles: minimal + tech · 1 page(s), 1920×1080

## Prompt

> Build a 1920×1080 bento-grid banner: season-index.png and for-you.png as two tall phone tiles, a dark headline tile and two number tiles taken from the screenshots (1043 shows in 2025, 8388 award votes). Clean warm greys with the app's orange.

> 做一张 1920×1080 的 Bento 网格横幅：season-index.png 和 for-you.png 各占一个竖长的手机格，再加一个深色标题格和两个数字格（取自截图：2025 年 1043 部新番、年鉴 8388 份投票）。干净的暖灰配 App 的橙色。

## Sources

- `fanji/season-index.png`
- `fanji/for-you.png`

番迹 screenshots: used for the README images only, not included in the repository.

## Reproduce

```bash
npm run gallery -- 05-bento
```

The build writes the editable project to `project/` (git-ignored); open it with any MCP client (`open_project`), edit, and `export_design`. Design decisions were written by an AI assistant and replayed by [`build.ts`](../build.ts); see [verification.json](verification.json) for the protection checks.
