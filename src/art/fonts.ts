/**
 * Font stacks for the composer. Only installed system fonts are named (the renderer reports
 * fallbacks), ordered so the first family exists on the current platform, with CJK coverage.
 */
export type FontSet = { sans: string; display: string; serif: string; mono: string }

/** CJK copy needs a CJK family first, otherwise the renderer reports a fallback for every glyph. */
export function fontsFor(text: string, platform: NodeJS.Platform = process.platform): FontSet {
  const base = platformFonts(platform)
  if (!/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(text)) return base
  if (platform === 'win32') return { sans: '"Microsoft YaHei", "Yu Gothic", "Segoe UI", sans-serif', display: '"Microsoft YaHei", "Segoe UI", sans-serif', serif: '"SimSun", "Yu Mincho", Georgia, serif', mono: '"Microsoft YaHei", Consolas, monospace' }
  if (platform === 'darwin') return { sans: '"PingFang SC", "Hiragino Sans", "Helvetica Neue", sans-serif', display: '"PingFang SC", "Helvetica Neue", sans-serif', serif: '"Songti SC", "Hiragino Mincho ProN", Georgia, serif', mono: '"PingFang SC", Menlo, monospace' }
  return { sans: '"Noto Sans CJK SC", "Noto Sans", sans-serif', display: '"Noto Sans CJK SC", "Noto Sans", sans-serif', serif: '"Noto Serif CJK SC", "Noto Serif", serif', mono: '"Noto Sans Mono CJK SC", "DejaVu Sans Mono", monospace' }
}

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
