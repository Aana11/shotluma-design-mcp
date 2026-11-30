# 1:1 placement proof

1:1 像素证明

Styles: minimal · 1 page(s), 1500×3060

## Prompt

> Place discover.png at its native size (1320×2848) on a 1500×3060 canvas with a caption: no frame, no rounding, no scaling.

> 把 discover.png 以原始尺寸（1320×2848）放在 1500×3060 画布上并加说明：不加边框、不做圆角、不缩放。

## Sources

- `fanji/discover.png`

番迹 screenshots: used for the README images only, not included in the repository.

## Reproduce

```bash
npm run gallery -- proof-1to1
```

The build writes the editable project to `project/` (git-ignored); open it with any MCP client (`open_project`), edit, and `export_design`. Design decisions were written by an AI assistant and replayed by [`build.ts`](../build.ts); see [verification.json](verification.json) for the protection checks.
