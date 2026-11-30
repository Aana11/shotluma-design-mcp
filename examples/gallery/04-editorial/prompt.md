# Editorial — news feature

编辑排版 — 资讯功能图

Styles: editorial · 1 page(s), 1080×1350

## Prompt

> Design a magazine-style 1080×1350 image for the news tab using news.png: paper background, large serif headline in a column, issue number and rules, the screenshot as an original rectangle in a thin frame. No rounding, keep every pixel.

> 用 news.png 为资讯页设计一张杂志风格的 1080×1350 图片：纸张底色、分栏的大号衬线标题、期号与分隔线，截图用细边框的原始矩形呈现。不做圆角，保留每个像素。

## Sources

- `fanji/news.png`

番迹 screenshots: used for the README images only, not included in the repository.

## Reproduce

```bash
npm run gallery -- 04-editorial
```

The build writes the editable project to `project/` (git-ignored); open it with any MCP client (`open_project`), edit, and `export_design`. Design decisions were written by an AI assistant and replayed by [`build.ts`](../build.ts); see [verification.json](verification.json) for the protection checks.
