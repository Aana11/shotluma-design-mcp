/**
 * Small, dependency-free color math on the schema's color strings (#rgb, #rgba,
 * #rrggbb, #rrggbbaa, rgb(), rgba(), transparent). Used by the renderer (grain tint),
 * the art-direction composer (derived palettes) and validation (contrast).
 */
export type Rgba = [number, number, number, number]

export function parseColor(color: string): Rgba | null {
  const value = color.trim()
  if (value === 'transparent') return [0, 0, 0, 0]
  const hex = /^#([0-9a-f]{3,8})$/i.exec(value)?.[1]
  if (hex) {
    if (hex.length === 3 || hex.length === 4) {
      const [r, g, b, a = 'f'] = hex.split('')
      return [parseInt(r! + r!, 16), parseInt(g! + g!, 16), parseInt(b! + b!, 16), parseInt(a + a, 16) / 255]
    }
    if (hex.length === 6 || hex.length === 8) {
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
      return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), a]
    }
    return null
  }
  const rgb = /^rgba?\(([^)]*)\)$/i.exec(value)?.[1]
  if (rgb) {
    const parts = rgb.split(',').map((part) => Number(part.trim()))
    if (parts.length < 3 || parts.some((part) => !Number.isFinite(part))) return null
    return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1]
  }
  return null
}

const clamp255 = (value: number) => Math.max(0, Math.min(255, Math.round(value)))
const hex2 = (value: number) => clamp255(value).toString(16).padStart(2, '0')

export function toHex([r, g, b, a]: Rgba): string {
  return a >= 0.999 ? `#${hex2(r)}${hex2(g)}${hex2(b)}` : `#${hex2(r)}${hex2(g)}${hex2(b)}${hex2(a * 255)}`
}

export function toRgba([r, g, b, a]: Rgba): string {
  return `rgba(${clamp255(r)},${clamp255(g)},${clamp255(b)},${Math.round(Math.max(0, Math.min(1, a)) * 1000) / 1000})`
}

/** Linear sRGB-space mix: t = 0 → a, t = 1 → b. Returns hex. */
export function mix(a: string, b: string, t: number): string {
  const ca = parseColor(a) ?? [0, 0, 0, 1]
  const cb = parseColor(b) ?? [0, 0, 0, 1]
  return toHex([0, 1, 2, 3].map((i) => ca[i]! + (cb[i]! - ca[i]!) * t) as Rgba)
}

export function withAlpha(color: string, alpha: number): string {
  const c = parseColor(color) ?? [0, 0, 0, 1]
  return toRgba([c[0], c[1], c[2], alpha])
}

export function relativeLuminance(color: string): number | null {
  const c = parseColor(color)
  if (!c) return null
  const channel = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2])
}

export function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  if (la === null || lb === null) return null
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

export const isDark = (color: string) => (relativeLuminance(color) ?? 1) < 0.2

/** HSL helpers for derived accents. h in degrees, s/l in 0..1. */
export function toHsl(color: string): [number, number, number] {
  const [r, g, b] = (parseColor(color) ?? [0, 0, 0, 1]).map((v, i) => (i < 3 ? v / 255 : v)) as Rgba
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  return [h, s, l]
}

export function fromHsl(h: number, s: number, l: number, a = 1): string {
  const hue = (((h % 360) + 360) % 360) / 360
  const sat = Math.max(0, Math.min(1, s))
  const lig = Math.max(0, Math.min(1, l))
  if (sat === 0) return toHex([lig * 255, lig * 255, lig * 255, a])
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat
  const p = 2 * lig - q
  const conv = (t: number) => {
    let x = t
    if (x < 0) x += 1
    if (x > 1) x -= 1
    if (x < 1 / 6) return p + (q - p) * 6 * x
    if (x < 1 / 2) return q
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6
    return p
  }
  return toHex([conv(hue + 1 / 3) * 255, conv(hue) * 255, conv(hue - 1 / 3) * 255, a])
}
