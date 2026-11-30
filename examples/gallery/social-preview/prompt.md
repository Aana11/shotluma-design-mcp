# Social preview

社交预览图

Styles: minimal + tech · 1 page(s), 1280×640

## Prompt

> A 1280×640 GitHub social preview: the tagline on the left, three real screenshots in phones on the right.

> 1280×640 的 GitHub 社交预览图：左侧标语，右侧三台手机展示真实截图。

## Sources

- `fanji/discover.png`
- `fanji/schedule-timeline.png`
- `fanji/awards-2025.png`

番迹 screenshots: used for the README images only, not included in the repository.

## Reproduce

```bash
npm run gallery -- social-preview
```

The build writes the editable project to `project/` (git-ignored); open it with any MCP client (`open_project`), edit, and `export_design`. Design decisions were written by an AI assistant and replayed by [`build.ts`](../build.ts); see [verification.json](verification.json) for the protection checks.
