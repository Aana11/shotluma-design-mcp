/**
 * Font stacks for the composer. Only installed system fonts are named (the renderer reports
 * fallbacks), ordered so the first family exists on the current platform, with CJK coverage.
 */
export type FontSet = { sans: string; display: string; serif: string; mono: string }

export function platformFonts(platform: NodeJS.Platform = process.platform): FontSet {
  if (platform === 'win32') {
    return {
      sans: '"Segoe UI", "Microsoft YaHei", "Yu Gothic", sans-serif',
      display: '"Segoe UI", "Microsoft YaHei", sans-serif',
      serif: 'Georgia, "SimSun", "Yu Mincho", serif',
      mono: 'Consolas, "Cascadia Mono", "Microsoft YaHei", monospace',
    }
  }
  if (platform === 'darwin') {
    return {
      sans: '"Helvetica Neue", "PingFang SC", "Hiragino Sans", sans-serif',
      display: '"Helvetica Neue", "PingFang SC", sans-serif',
      serif: 'Georgia, "Songti SC", "Hiragino Mincho ProN", serif',
      mono: 'Menlo, "PingFang SC", monospace',
    }
  }
  return {
    sans: '"Noto Sans", "Noto Sans CJK SC", "DejaVu Sans", sans-serif',
    display: '"Noto Sans", "Noto Sans CJK SC", sans-serif',
    serif: '"Noto Serif", "Noto Serif CJK SC", "DejaVu Serif", serif',
    mono: '"DejaVu Sans Mono", "Noto Sans Mono CJK SC", monospace',
  }
}
