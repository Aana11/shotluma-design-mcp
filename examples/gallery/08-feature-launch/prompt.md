# Feature Launch — annotated banner with a 1:1 magnifier

新功能发布 — 带标注与 1:1 放大镜的横幅

Styles: tech + bold · 1 page(s), 1920×1080

## Prompt

> Make a 1920×1080 launch banner for the series view (series.png): dark night background with a subtle grid and orange glow, a "新功能" badge, headline on the left, the phone in the middle with callouts beside it, and a magnifier that shows one card of the screenshot at its original 1:1 pixels — cropping that one card for the magnifier is fine.

> 为关联系列页（series.png）做一张 1920×1080 发布横幅：深夜背景加细网格和橙色光晕、“新功能”徽章、左侧标题、中间手机、旁边加功能标注，再用一个放大镜以 1:1 原始像素展示截图里的一张卡片——为放大镜裁切这一张卡片可以。

## Sources

- `fanji/series.png`

番迹 screenshots: used for the README images only, not included in the repository.

## Reproduce

```bash
npm run gallery -- 08-feature-launch
```

The build writes the editable project to `project/` (git-ignored); open it with any MCP client (`open_project`), edit, and `export_design`. Design decisions were written by an AI assistant and replayed by [`build.ts`](../build.ts); see [verification.json](verification.json) for the protection checks.
