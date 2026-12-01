/**
 * Colors for art directions, derived from the product itself.
 *
 * productColors() samples the screenshot (read-only, after the hash check) for its UI base color
 * and its most frequent saturated hues. derivePalette() turns those into a canvas palette for an
 * art direction and visual style. A saved visual system's accent/text take precedence. No brand
 * color is built in; when a UI has no saturated color at all, a neutral blue placeholder is used
 * and reported.
 */
import sharp from 'sharp'
import { contrastRatio, fromHsl, isDark, mix, relativeLuminance, toHsl } from '../engine/color.js'
import type { ArtDirectionId, VisualStyleId, VisualSystem } from '../engine/schema.js'

export type ProductColors = { base: string; accent: string; accent2: string; darkUi: boolean; placeholderAccent: boolean }

export async function productColors(bytes: Buffer): Promise<ProductColors> {
  const { data, info } = await sharp(bytes).resize({ width: 64, height: 64, fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const px = (i: number) => [data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!] as const
  const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
  // Base: the first rows (status bar / app background).
  let br = 0
  let bg = 0
  let bb = 0
  const n = info.width * 4
  for (let i = 0; i < n; i += 1) {
    const [r, g, b] = px(i)
    br += r; bg += g; bb += b
  }
  const base = hex(br / n, bg / n, bb / n)
  // Saturated hue buckets (24 × 15°), weighted by saturation.
  const buckets = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }))
  for (let i = 0; i < info.width * info.height; i += 1) {
    const [r, g, b] = px(i)
    const [h, s, l] = toHsl(hex(r, g, b))
    if (s < 0.38 || l < 0.22 || l > 0.8) continue
    const bucket = buckets[Math.floor(h / 15) % 24]!
    const w = s * s
    bucket.w += w; bucket.r += r * w; bucket.g += g * w; bucket.b += b * w
  }
  const ranked = buckets.map((bucket, index) => ({ ...bucket, index })).filter((bucket) => bucket.w > 0.6).sort((a, b) => b.w - a.w)
  const colorOf = (bucket: (typeof ranked)[number]) => hex(bucket.r / bucket.w, bucket.g / bucket.w, bucket.b / bucket.w)
  const first = ranked[0]
  const second = ranked.find((bucket) => first && Math.min(Math.abs(bucket.index - first.index), 24 - Math.abs(bucket.index - first.index)) >= 3)
  const accent = first ? colorOf(first) : '#3b6fd8'
  const accent2 = second ? colorOf(second) : fromHsl(toHsl(accent)[0] + 40, Math.max(0.5, toHsl(accent)[1]), 0.6)
  return { base, accent, accent2, darkUi: isDark(base), placeholderAccent: !first }
}

export type Palette = {
  dark: boolean
  bg: string
  bg2: string
  surface: string
  text: string
  muted: string
  accent: string
  accent2: string
  glow: string
  ink: string
  paper: string
}

const DARK_DIRECTIONS = new Set<ArtDirectionId>(['cinematic-hero', 'future-material'])

/** Ensures text reaches the contrast target against bg by walking its lightness. */
function readable(text: string, bg: string, target: number): string {
  let color = text
  const [h, s] = toHsl(text)
  const darkBg = (relativeLuminance(bg) ?? 1) < 0.35
  for (let step = 0; step < 20 && (contrastRatio(color, bg) ?? 21) < target; step += 1) {
    const l = toHsl(color)[2]
    color = fromHsl(h, s, darkBg ? Math.min(0.98, l + 0.05) : Math.max(0.04, l - 0.05))
  }
  return color
}

export function derivePalette(product: ProductColors, direction: ArtDirectionId, styles: VisualStyleId[], saved?: VisualSystem | null): Palette {
  const accentSource = saved?.palette['accent'] ?? product.accent
  let [h, s] = toHsl(accentSource)
  const style = styles[0]
  if (style === 'premium' || style === 'minimal') s *= 0.6
  if (style === 'playful' || style === 'bold') s = Math.min(1, s * 1.2 + 0.1)
  if (style === 'soft') s *= 0.7
  s = Math.max(0.25, Math.min(0.95, s))
  const accent = fromHsl(h, Math.max(s, 0.55), style === 'soft' ? 0.62 : 0.55)
  const accent2 = saved?.palette['accent2'] ?? fromHsl(toHsl(product.accent2)[0], Math.max(0.5, s), 0.58)
  let dark = DARK_DIRECTIONS.has(direction) || (style === 'tech' && direction !== 'organic-art' && direction !== 'creative-collage' && direction !== 'neo-brutalism')
  if (direction === 'product-sculpture' && (style === 'premium' || style === 'tech')) dark = true
  if (direction === 'typography-driven' && (style === 'bold' || style === 'premium')) dark = true
  let bg: string
  let bg2: string
  let surface: string
  switch (direction) {
    case 'neo-brutalism':
      bg = fromHsl(h, Math.min(0.9, s + 0.2), 0.66)
      bg2 = fromHsl(h + 165, 0.9, 0.62)
      surface = '#ffffff'
      dark = false
      break
    case 'creative-collage':
      bg = fromHsl(38, 0.32, 0.9)
      bg2 = fromHsl(h, 0.55, 0.78)
      surface = '#fffdf8'
      dark = false
      break
    case 'organic-art':
      bg = fromHsl(h + 25, 0.28, 0.93)
      bg2 = fromHsl(h, 0.42, 0.8)
      surface = fromHsl(h, 0.3, 0.97)
      dark = false
      break
    default:
      if (dark) {
        bg = fromHsl(h, 0.32, 0.055)
        bg2 = fromHsl(h, 0.42, 0.15)
        surface = fromHsl(h, 0.22, 0.13)
      } else {
        bg = fromHsl(h, style === 'minimal' ? 0.12 : 0.3, 0.955)
        bg2 = fromHsl(h + 18, 0.42, 0.87)
        surface = '#ffffff'
      }
  }
  const textBase = saved?.palette['text'] && isDark(saved.palette['text']) !== dark ? saved.palette['text'] : dark ? fromHsl(h, 0.2, 0.96) : fromHsl(h, 0.35, 0.1)
  const text = readable(textBase, bg, 7)
  const muted = readable(mix(text, bg, 0.38), bg, 4.5)
  return {
    dark,
    bg, bg2, surface, text, muted,
    accent,
    accent2,
    glow: fromHsl(h, 0.85, dark ? 0.62 : 0.7),
    ink: dark ? '#f4f5f8' : '#111214',
    paper: dark ? fromHsl(h, 0.2, 0.08) : '#fbfaf7',
  }
}
