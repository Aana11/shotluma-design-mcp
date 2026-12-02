/**
 * Art-direction composer: turns an ArtCombo into ordinary, editable operations.
 *
 *   composition  → skeleton (title zone, product zone, auxiliary zone, seam/axis)
 *   presentation → where and how the screenshots appear (devices, cards, stacks, callouts)
 *   art direction→ background, light, material and typography (a secondary direction adds its
 *                  atmosphere only)
 *   visual style → palette relationships (via art/palette.ts) and type character
 *
 * Every combination is valid. Output is plain add_layer/set_background operations, so the result
 * is structured, editable and renders identically every time (seeded randomness only).
 *
 * Protection: decoration is painted behind the product or in zones that never touch it; devices
 * and cards stay upright and fully on the canvas. Tilt, perspective, crop, overlap and real
 * corners are used only when the user granted them for every screenshot involved; otherwise the
 * expression is toned down and listed in `degraded`. The composer never writes a grant and never
 * sets a screen display (devices inherit layer > page > project > preserve).
 */
import { fromHsl, mix, toHsl, withAlpha } from '../engine/color.js'
import { deviceGeometry, type Rect } from '../engine/geometry.js'
import type { ArtCombo, ArtDirectionId, DeviceLayer, GrantableEffect, ScreenDisplay } from '../engine/schema.js'
import type { FontSet } from './fonts.js'
import { planDevices, type DevicePlan } from './multi-device.js'
import { defaultDeviceLayout } from './device-layout-catalog.js'
import { DesignError } from '../errors.js'
import type { Palette } from './palette.js'
import { VISUAL_STYLES } from '../style/visual-styles.js'

export type ComposeItem = { assetId: string; aspect: number; protected: boolean; grants: GrantableEffect[] }
export type ComposeText = { headline?: string; subheadline?: string; eyebrow?: string; features?: string[] }

export type ComposeRequest = {
  width: number
  height: number
  items: ComposeItem[]
  text: ComposeText
  combo: ArtCombo
  palette: Palette
  fonts: FontSet
  /** Effective screen display the devices will inherit (geometry depends on it). */
  display: ScreenDisplay
  seed: number
  keepAllScreens?: boolean
  series?: { index: number; count: number }
}

export type ComposeResult = {
  background: Record<string, unknown>
  layers: Record<string, unknown>[]
  notes: string[]
  degraded: string[]
  productRects: Rect[]
  devicePlan?: DevicePlan
}

type L = Record<string, unknown>

const r1 = (v: number) => Math.round(v * 10) / 10
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const grow = (rect: Rect, d: number): Rect => ({ x: rect.x - d, y: rect.y - d, width: rect.width + 2 * d, height: rect.height + 2 * d })
const intersects = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const center = (rect: Rect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------
// Text fitting (estimates; the renderer measures exactly afterwards)
// ---------------------------------------------------------------------------

const isCjk = (ch: string) => /[⺀-鿿가-힯豈-﫿＀-￯]/.test(ch)

function lineCount(text: string, size: number, width: number, factor: number, trackingEm: number): { lines: number; widest: number } {
  let lines = 0
  let widest = 0
  for (const paragraph of text.split('\n')) {
    let line = 0
    let count = 1
    const tokens = paragraph.match(/[⺀-鿿가-힯豈-﫿＀-￯]|[^\s⺀-鿿가-힯豈-﫿＀-￯]+|\s+/g) ?? []
    for (const token of tokens) {
      // CJK glyphs and full-width punctuation are a full em; a small margin keeps estimates from
      // landing exactly on the limit (which would orphan the last character in the render).
      const w = [...token].reduce((sum, ch) => sum + (isCjk(ch) ? size * 1.04 : size * factor) + size * Math.max(0, trackingEm), 0)
      widest = Math.max(widest, /\s/.test(token) ? 0 : w)
      if (line + w > width && line > 0 && !/^\s+$/.test(token)) {
        count += 1
        line = w
      } else line += w
    }
    lines += count
  }
  return { lines, widest }
}

/** Estimated width of one unwrapped line. */
const lineWidth = (text: string, size: number, factor: number) => [...text].reduce((sum, ch) => sum + (isCjk(ch) ? size : /\s/.test(ch) ? size * 0.3 : size * factor), 0)

const NL = String.fromCharCode(10)

export function fitFont(text: string, width: number, maxHeight: number, opts: { max: number; min: number; lineHeight: number; factor?: number; trackingEm?: number }): { size: number; lines: number } {
  const factor = opts.factor ?? 0.56
  // Intentional line breaks are part of the design: each written line must fit on one line.
  const written = text.includes(NL) ? text.split(NL).length : 0
  let size = opts.max
  for (let i = 0; i < 60; i += 1) {
    const { lines, widest } = lineCount(text, size, width * 0.97, factor, opts.trackingEm ?? 0)
    if ((lines * size * opts.lineHeight <= maxHeight && widest <= width * 0.97 && (written === 0 || lines === written)) || size <= opts.min) return { size: Math.round(Math.max(size, opts.min)), lines }
    size *= 0.95
  }
  return { size: Math.round(opts.min), lines: lineCount(text, opts.min, width, factor, opts.trackingEm ?? 0).lines }
}

// ---------------------------------------------------------------------------
// Skeleton (composition)
// ---------------------------------------------------------------------------

type Skeleton = {
  title: Rect
  align: 'left' | 'center'
  hero: Rect
  aux?: Rect
  side: 'left' | 'right' | 'center'
  seam?: { axis: 'y' | 'x'; at: number }
  axisAngle?: number
}

function skeleton(composition: ArtCombo['composition'], W: number, H: number, m: number, flip: boolean): Skeleton {
  const portrait = H > W * 1.15
  const landscape = W > H * 1.15
  const right = flip ? 'left' : 'right'
  const mirror = (rect: Rect): Rect => (flip ? { ...rect, x: W - rect.x - rect.width } : rect)
  switch (composition) {
    case 'hero-center':
      return landscape
        ? { title: mirror({ x: m, y: H * 0.2, width: W * 0.38, height: H * 0.5 }), align: 'left', hero: mirror({ x: W * 0.44, y: m, width: W * 0.56 - m, height: H - 2 * m }), side: right }
        : { title: { x: m, y: m * 1.3, width: W - 2 * m, height: H * (portrait ? 0.19 : 0.22) }, align: 'center', hero: { x: m, y: H * (portrait ? 0.26 : 0.3), width: W - 2 * m, height: H * (portrait ? 0.74 : 0.7) - m }, side: 'center' }
    case 'offset-hero':
      return landscape
        ? { title: mirror({ x: m, y: H * 0.12, width: W * 0.4, height: H * 0.46 }), align: 'left', hero: mirror({ x: W * 0.47, y: m, width: W * 0.53 - m, height: H - 2 * m }), aux: mirror({ x: m, y: H * 0.62, width: W * 0.4, height: H * 0.38 - m }), side: right }
        : { title: mirror({ x: m, y: m * 1.3, width: W * 0.7, height: H * 0.2 }), align: 'left', hero: mirror({ x: W * 0.36, y: H * 0.25, width: W * 0.64 - m, height: H * 0.75 - m }), aux: mirror({ x: m, y: H * 0.34, width: W * 0.3, height: H * 0.56 }), side: right }
    case 'split-band':
      return landscape
        ? { title: mirror({ x: m, y: H * 0.22, width: W * 0.38, height: H * 0.4 }), align: 'left', hero: mirror({ x: W * 0.46, y: m, width: W * 0.54 - m, height: H - 2 * m }), seam: { axis: 'x', at: flip ? W * 0.56 : W * 0.44 }, side: right }
        : { title: { x: m, y: m * 1.4, width: W - 2 * m, height: H * 0.25 }, align: 'left', hero: { x: m * 1.5, y: H * 0.33, width: W - 3 * m, height: H * 0.67 - m }, seam: { axis: 'y', at: H * 0.5 }, side: 'center' }
    case 'diagonal':
      return landscape
        ? { title: mirror({ x: m, y: m * 1.2, width: W * 0.46, height: H * 0.42 }), align: 'left', hero: mirror({ x: W * 0.5, y: H * 0.12, width: W * 0.5 - m, height: H * 0.88 - m }), side: right, axisAngle: -16 }
        : { title: mirror({ x: m, y: m * 1.3, width: W * 0.8, height: H * 0.22 }), align: 'left', hero: mirror({ x: W * 0.24, y: H * 0.3, width: W * 0.76 - m, height: H * 0.7 - m }), side: right, axisAngle: -16 }
    case 'layered-depth':
      return landscape
        ? { title: mirror({ x: m, y: H * 0.22, width: W * 0.36, height: H * 0.5 }), align: 'left', hero: mirror({ x: W * 0.42, y: m * 0.8, width: W * 0.58 - m, height: H - 1.6 * m }), side: right }
        : { title: { x: m, y: m * 1.3, width: W - 2 * m, height: H * 0.17 }, align: 'center', hero: { x: m * 0.7, y: H * 0.24, width: W - 1.4 * m, height: H * 0.76 - m }, side: 'center' }
    case 'type-grid':
      return landscape
        ? { title: mirror({ x: m, y: m, width: W * 0.52, height: H * 0.62 }), align: 'left', hero: mirror({ x: W * 0.6, y: m, width: W * 0.4 - m, height: H - 2 * m }), aux: mirror({ x: m, y: H * 0.7, width: W * 0.5, height: H * 0.3 - m }), side: right }
        : { title: { x: m, y: m * 1.2, width: W - 2 * m, height: H * 0.4 }, align: 'left', hero: mirror({ x: W * 0.42, y: H * 0.43, width: W * 0.58 - m, height: H * 0.57 - m }), aux: mirror({ x: m, y: H * 0.6, width: W * 0.33, height: H * 0.34 }), side: right }
    case 'collage-board':
      return landscape
        ? { title: mirror({ x: m, y: H * 0.18, width: W * 0.42, height: H * 0.44 }), align: 'left', hero: mirror({ x: W * 0.5, y: m * 1.2, width: W * 0.5 - 2 * m, height: H - 2.4 * m }), side: right }
        : { title: { x: m, y: m * 1.2, width: W - 2 * m, height: H * 0.24 }, align: 'left', hero: { x: W * 0.13, y: H * 0.31, width: W * 0.74, height: H * 0.69 - m * 1.4 }, side: 'center' }
    case 'panorama':
      return landscape
        ? { title: { x: m, y: m, width: W * 0.42, height: H * 0.3 }, align: 'left', hero: { x: W * 0.46, y: m, width: W * 0.54 - m, height: H - 2 * m }, side: 'right' }
        : { title: { x: m, y: m * 1.3, width: W - 2 * m, height: H * 0.17 }, align: 'left', hero: { x: m, y: H * 0.235, width: W - 2 * m, height: H * 0.765 - m }, side: 'center' }
  }
}

// ---------------------------------------------------------------------------
// Product placement (presentation)
// ---------------------------------------------------------------------------

type Product = { rect: Rect; bounds?: Rect; layer: L; kind: 'device' | 'image' }

function frameFor(aspect: number): DeviceLayer['frame'] {
  if (aspect < 0.62) return 'phone'
  if (aspect <= 1.05) return 'tablet'
  return 'browser'
}

function fitDevice(frame: DeviceLayer['frame'], aspect: number, box: Rect, display: ScreenDisplay, align: 'center' | 'bottom' | 'top' = 'center'): Rect {
  const ratio = deviceGeometry(frame, 1000, aspect, { screenDisplay: display }).height / 1000
  const width = Math.min(box.width, box.height / ratio)
  const height = width * ratio
  const x = box.x + (box.width - width) / 2
  const y = align === 'bottom' ? box.y + box.height - height : align === 'top' ? box.y : box.y + (box.height - height) / 2
  return { x, y, width, height }
}

function fitCard(aspect: number, box: Rect): Rect {
  const width = Math.min(box.width, box.height * aspect)
  const height = width / aspect
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

/** Smooth closed blob through n jittered points (Catmull-Rom → cubic Bézier), in a 100×100 box. */
export function blobPath(random: () => number, points = 8, jitter = 0.22): string {
  const pts = Array.from({ length: points }, (_, i) => {
    const angle = (i / points) * Math.PI * 2
    const radius = 50 * (1 - jitter + random() * jitter * 2) * 0.98
    return [50 + Math.cos(angle) * radius, 50 + Math.sin(angle) * radius] as const
  })
  const at = (i: number) => pts[(i + points) % points]!
  let d = `M${r1(at(0)[0])} ${r1(at(0)[1])}`
  for (let i = 0; i < points; i += 1) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += `C${r1(c1[0]!)} ${r1(c1[1]!)} ${r1(c2[0]!)} ${r1(c2[1]!)} ${r1(p2[0])} ${r1(p2[1])}`
  }
  return `${d}Z`
}

/** Torn-paper polygon: straight long edges with a jagged tear on one side, 100×100 box. */
function tornPath(random: () => number): string {
  const pts: string[] = ['M0 4', 'L100 0', 'L98 100']
  for (let x = 98; x >= 0; x -= 4 + random() * 4) pts.push(`L${r1(x)} ${r1(92 + random() * 8)}`)
  pts.push('L2 96', 'Z')
  return pts.join(' ')
}

function wavePath(random: () => number, waves = 3): string {
  let d = 'M0 50'
  const step = 100 / waves
  for (let i = 0; i < waves; i += 1) {
    const x = i * step
    const amp = 30 + random() * 15
    d += ` C${r1(x + step * 0.33)} ${r1(50 - amp)} ${r1(x + step * 0.66)} ${r1(50 + amp)} ${r1(x + step)} 50`
  }
  return d
}

// ---------------------------------------------------------------------------
// Composer
// ---------------------------------------------------------------------------

type Ctx = {
  W: number
  H: number
  u: number
  m: number
  req: ComposeRequest
  pal: Palette
  sk: Skeleton
  random: () => number
  /** Atmosphere: background decoration, always below the copy. */
  back: L[]
  /** Copy (headline, subheadline, eyebrow, labels), above the atmosphere and below the products. */
  text: L[]
  front: L[]
  products: Product[]
  devicePlan?: DevicePlan
  notes: string[]
  degraded: string[]
  background: Record<string, unknown>
  has: (effect: GrantableEffect) => boolean
  typo: TypeSpec
  frameColor: string
  deviceShadows: L[]
  keepOut: () => Rect[]
}

type TypeSpec = {
  headlineFont: string
  bodyFont: string
  weight: number
  bodyWeight: number
  lineHeight: number
  trackingEm: number
  upper: boolean
  scale: number
  color: string
  subColor: string
  eyebrowColor: string
  eyebrowFont?: string
  fill?: L
  highlightLast?: string
  maxLinesShare?: number
}

const shadow = (x: number, y: number, blur: number, color: string, spread = 0) => ({ x: r1(x), y: r1(y), blur: r1(blur), spread: r1(spread), color })

function addText(ctx: Ctx): void {
  const { sk, req, typo, u } = ctx
  const text = req.text
  const headline = (text.headline && text.headline.trim()) || 'Your headline here'
  if (!text.headline) ctx.notes.push('No headline was given; a placeholder is used. Write one idea in a few short words.')
  const rect = sk.title
  let y = rect.y
  const align = sk.align
  const blocks: L[] = []
  if (text.eyebrow) {
    const size = Math.round(clamp(u * 0.026, 12, 64))
    blocks.push({ type: 'text', name: 'eyebrow', text: text.eyebrow, x: r1(rect.x), y: r1(y), width: r1(rect.width), style: { fontFamily: typo.eyebrowFont ?? typo.bodyFont, fontSize: size, fontWeight: 700, color: typo.eyebrowColor, align, letterSpacing: r1(size * 0.18), textTransform: 'uppercase', lineHeight: 1.2 } })
    y += size * 1.9
  }
  const subWidth = Math.min(rect.width, u * 1.1)
  const preferredSubSize = Math.round(clamp(u * 0.034 * Math.min(1.15, typo.scale), 13, 90))
  const subFit = text.subheadline && ctx.devicePlan ? fitFont(text.subheadline, subWidth, rect.height * 0.4, {
    max: preferredSubSize, min: Math.min(preferredSubSize, 12), lineHeight: 1.38, factor: 0.63,
  }) : { size: preferredSubSize, lines: 2 }
  const subReserve = text.subheadline ? subFit.size * 1.4 * subFit.lines + u * (ctx.devicePlan ? 0.034 : 0.02) : 0
  const latinFactor = typo.upper ? 0.7 : typo.weight >= 800 ? 0.6 : 0.56
  const fit = fitFont(headline, rect.width, Math.max(u * 0.08, rect.y + rect.height - y - subReserve), {
    max: u * 0.11 * typo.scale, min: u * (ctx.devicePlan ? 0.023 : 0.045), lineHeight: typo.lineHeight, factor: latinFactor, trackingEm: typo.trackingEm,
  })
  const head: L = {
    type: 'text', name: 'headline', text: headline, x: r1(rect.x), y: r1(y), width: r1(rect.width),
    style: {
      fontFamily: typo.headlineFont, fontSize: fit.size, fontWeight: typo.weight, color: typo.color, align,
      lineHeight: typo.lineHeight, letterSpacing: r1(fit.size * typo.trackingEm), ...(typo.upper ? { textTransform: 'uppercase' } : {}),
      ...(typo.fill ? { fill: typo.fill } : {}),
    },
  }
  if (typo.highlightLast) {
    const words = headline.split(/\s+/).filter(Boolean)
    const last = words.length > 1 ? words[words.length - 1]!.replace(/[.,!?。，！？]+$/u, '') : ''
    if (last.length >= 2) head['highlights'] = [{ text: last, color: typo.highlightLast }]
  }
  blocks.push(head)
  y += fit.lines * fit.size * typo.lineHeight + u * 0.022
  if (text.subheadline) {
    const x = align === 'center' ? rect.x + (rect.width - subWidth) / 2 : rect.x
    blocks.push({ type: 'text', name: 'subheadline', text: text.subheadline, x: r1(x), y: r1(y), width: r1(subWidth), style: { fontFamily: typo.bodyFont, fontSize: subFit.size, fontWeight: typo.bodyWeight, color: typo.subColor, align, lineHeight: 1.38 } })
  }
  ctx.text.push(...blocks)
}

function placeProducts(ctx: Ctx): void {
  const { req, sk } = ctx
  const hero = sk.hero
  const items = req.items
  const presentation = req.combo.presentation
  const index = req.series ? req.series.index % Math.max(1, items.length) : 0
  const frame = (item: ComposeItem) => req.combo.deviceLayout?.frame ?? frameFor(item.aspect)
  const device = (item: ComposeItem, rect: Rect, extra: L = {}): Product => ({
    kind: 'device', rect,
    layer: { type: 'device', name: 'product', frame: frame(item), assetId: item.assetId, x: r1(rect.x), y: r1(rect.y), width: r1(rect.width), frameOptions: { color: ctx.frameColor }, ...(ctx.deviceShadows.length > 0 ? { shadows: ctx.deviceShadows } : {}), ...extra },
  })
  const cardRadius = (item: ComposeItem, rect: Rect) => {
    if (usesPlanner(req) || req.keepAllScreens) return 0
    const wanted = Math.min(rect.width, rect.height) * 0.045
    if (!item.protected || item.grants.includes('cornerRadius')) return r1(wanted)
    return r1(Math.min(wanted, Math.min(rect.width, rect.height) * 0.03))
  }
  const card = (item: ComposeItem, rect: Rect, extra: L = {}): Product => ({
    kind: 'image', rect,
    layer: { type: 'image', name: 'product card', assetId: item.assetId, x: r1(rect.x), y: r1(rect.y), width: r1(rect.width), fit: 'contain', cornerRadius: cardRadius(item, rect), border: { width: r1(Math.max(2, ctx.u * 0.006)), color: ctx.pal.dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.9)' }, ...(ctx.deviceShadows.length > 0 ? { shadows: ctx.deviceShadows } : {}), ...extra },
  })
  const first = items[index] ?? items[0]!
  if (usesPlanner(req)) {
    const layout = req.combo.deviceLayout ?? { id: defaultDeviceLayout(req.combo) }
    const cards = !layout.frame && (presentation === 'card-stack' || presentation === 'frameless-card') && req.display === 'preserve'
    const primary = items.find((item) => item.assetId === layout.primaryAssetId) ?? first
    const plan = planDevices({
      area: hero, shortEdge: ctx.u, detailAspect: primary.aspect, layout,
      items: items.map((item) => {
        if (cards) return { ...item, screenPerWidth: Math.min(1, 1 / item.aspect) }
        const geometry = deviceGeometry(frame(item), 1000, item.aspect, { screenDisplay: req.display })
        return { ...item, aspect: 1000 / geometry.height, screenPerWidth: Math.min(geometry.screen.width, geometry.screen.height) / 1000 }
      }),
    })
    if (!plan.placements.length || plan.placements.some(({ rect }) => rect.width < 1 || rect.height < 1)) {
      throw new DesignError('DEVICE_LAYOUT_CANNOT_FIT', 'There is no room to place every screenshot. Increase the canvas or reduce the reserved area or spacing.')
    }
    ctx.devicePlan = plan
    ctx.notes.push(...plan.notes)
    const fallback = {
      rotation: 'Screens follow the fan arc upright. Tilting protected screenshots requires rotation permission.',
      occlusion: 'Screens form a stepped stack with space between them. Overlapping protected screenshots requires occlusion permission.',
      perspective: 'Screens are staggered on depth planes and face forward. Tilting in 3D requires perspective permission.',
      crop: 'The main screen is enlarged and kept complete. A cropped detail inset requires crop permission for that screenshot.',
    }
    ctx.degraded.push(...plan.report.missingPermissions.map((effect) => fallback[effect]))
    for (const placed of plan.placements) {
      const item = items.find((value) => value.assetId === placed.assetId)!
      const extra = {
        ...(placed.rotation ? { rotation: placed.rotation } : {}),
        ...(placed.perspective ? { perspective: placed.perspective } : {}),
        ...(placed.crop ? { crop: placed.crop, name: 'feature detail' } : {}),
      }
      const product = cards || placed.crop ? card(item, placed.rect, extra) : device(item, placed.rect, extra)
      // Paint these separately below all devices. A front device's drop shadow can otherwise
      // cover a screen even when the two physical frames have a visible gap.
      delete product.layer['shadows']
      product.bounds = placed.bounds
      ctx.products.push(product)
    }
    return
  }
  switch (presentation) {
    case 'device-hero':
    case 'screen-sequence': {
      ctx.products.push(device(first, fitDevice(frameFor(first.aspect), first.aspect, hero, req.display)))
      break
    }
    case 'feature-callout': {
      const share = sk.aux ? 1 : 0.6
      const box = sk.aux ? hero : { ...hero, width: hero.width * share, x: sk.side === 'left' ? hero.x : hero.x + hero.width * (1 - share) }
      ctx.products.push(device(first, fitDevice(frameFor(first.aspect), first.aspect, box, req.display)))
      break
    }
    case 'device-pair': {
      if (items.length < 2) {
        ctx.notes.push('device-pair needs two screenshots; one device is shown.')
        ctx.products.push(device(first, fitDevice(frameFor(first.aspect), first.aspect, hero, req.display)))
        break
      }
      const gap = ctx.u * 0.05
      const w = (hero.width - gap) / 2
      const offset = hero.height * 0.08
      const a = fitDevice(frameFor(items[0]!.aspect), items[0]!.aspect, { x: hero.x, y: hero.y + offset, width: w, height: hero.height - offset }, req.display)
      const b = fitDevice(frameFor(items[1]!.aspect), items[1]!.aspect, { x: hero.x + w + gap, y: hero.y, width: w, height: hero.height - offset }, req.display)
      ctx.products.push(device(items[0]!, a), device(items[1]!, b))
      break
    }
    case 'frameless-card': {
      const rect = fitCard(first.aspect, grow(hero, -ctx.u * 0.02))
      const tilt = ctx.req.combo.artDirection === 'creative-collage' || ctx.req.combo.artDirection === 'neo-brutalism'
      const canRotate = !first.protected || first.grants.includes('rotation')
      if (tilt && !canRotate) ctx.degraded.push('Card kept upright: tilting a protected screenshot needs the user\'s rotation permission.')
      ctx.products.push(card(first, rect, tilt && canRotate ? { rotation: -3 } : {}))
      break
    }
    case 'card-stack': {
      const list = items.length >= 3 ? [items[(index + 1) % items.length]!, items[index]!, items[(index + 2) % items.length]!] : items.length === 2 ? [items[index]!, items[(index + 1) % 2]!] : [first]
      const overlap = list.every((item) => !item.protected || item.grants.includes('occlusion'))
      if (list.length === 1) {
        ctx.products.push(card(first, fitCard(first.aspect, grow(hero, -ctx.u * 0.04))))
        break
      }
      if (!overlap) ctx.degraded.push('Cards placed side by side: overlapping protected screenshots needs the user\'s occlusion permission.')
      const gap = overlap ? -hero.width * 0.12 : ctx.u * 0.035
      const scales = list.length === 3 ? [0.78, 1, 0.78] : [1, 0.84]
      const total = scales.reduce((s, v) => s + v, 0)
      const unitW = (hero.width - gap * (list.length - 1)) / total
      let x = hero.x
      const placed = list.map((item, i) => {
        const w = unitW * scales[i]!
        const box = { x, y: hero.y + (1 - scales[i]!) * hero.height * 0.35, width: w, height: hero.height * scales[i]! }
        x += w + gap
        return { item, rect: fitCard(item.aspect, box), scale: scales[i]! }
      })
      // Paint smaller (farther) cards first.
      for (const p of [...placed].sort((a, b) => a.scale - b.scale)) ctx.products.push(card(p.item, p.rect))
      break
    }
  }
}

/** Estimated box of a text layer (before the renderer measures it). */
function textRect(layer: L): Rect {
  const style = (layer['style'] ?? {}) as { fontSize?: number; lineHeight?: number; letterSpacing?: number }
  const size = style.fontSize ?? 64
  const width = Number(layer['width'])
  const pad = Number(((layer['box'] ?? {}) as { padding?: number }).padding ?? 0)
  const lines = lineCount(String(layer['text'] ?? ''), size, Math.max(1, width - 2 * pad), 0.62, (style.letterSpacing ?? 0) / size).lines
  return { x: Number(layer['x']), y: Number(layer['y']), width, height: lines * size * (style.lineHeight ?? 1.2) + 2 * pad }
}

function keepOutOf(ctx: Ctx): Rect[] {
  return [
    ...ctx.products.map((p) => grow(p.bounds ?? p.rect, ctx.u * 0.04)),
    ...ctx.text.filter((layer) => layer['name'] !== 'outline echo').map((layer) => grow(textRect(layer), ctx.u * 0.01)),
  ]
}

/** Adds a front element only if it stays clear of every product (protected pixels are never covered). */
function front(ctx: Ctx, layer: L, rect: Rect): boolean {
  if (ctx.keepOut().some((zone) => intersects(zone, rect))) return false
  ctx.front.push(layer)
  return true
}

// --- art directions ---------------------------------------------------------

type Direction = {
  prepare: (ctx: Ctx) => void
  atmosphere: (ctx: Ctx) => void
}

const productBox = (ctx: Ctx): Rect => {
  const rects = ctx.products.map((p) => p.rect)
  if (rects.length === 0) return ctx.sk.hero
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  return { x, y, width: Math.max(...rects.map((r) => r.x + r.width)) - x, height: Math.max(...rects.map((r) => r.y + r.height)) - y }
}

const DIRECTIONS: Record<ArtDirectionId, Direction> = {
  'cinematic-hero': {
    prepare(ctx) {
      const { pal, req } = ctx
      ctx.frameColor = '#0c0d10'
      ctx.deviceShadows = [shadow(0, ctx.u * 0.04, ctx.u * 0.1, 'rgba(0,0,0,0.6)')]
      ctx.typo = { ...ctx.typo, weight: req.combo.visualStyles[0] === 'bold' ? 800 : 600, trackingEm: -0.012, lineHeight: 1.08, color: pal.text, subColor: pal.muted, eyebrowColor: pal.glow }
    },
    atmosphere(ctx) {
      const { pal, u, W, H } = ctx
      const p = productBox(ctx)
      const c = center(p)
      ctx.background = { type: 'gradient', gradient: { type: 'radial', cx: r1(c.x / W * 100) / 100, cy: r1((p.y + p.height * 0.3) / H * 100) / 100, stops: [{ color: pal.bg2, at: 0 }, { color: pal.bg, at: 0.55 }, { color: mix(pal.bg, '#000000', 0.5), at: 1 }] }, pattern: { kind: 'grain', color: 'rgba(255,255,255,0.075)', size: 4 } }
      ctx.back.push(
        { type: 'path', name: 'light beam', x: r1(c.x - p.width * 0.95), y: r1(-H * 0.04), width: r1(p.width * 1.9), height: r1(p.y + p.height * 0.62 + H * 0.04), d: 'M42 0 L58 0 L100 100 L0 100 Z', fill: { type: 'linear', angle: 180, stops: [{ color: withAlpha(pal.glow, 0.42), at: 0 }, { color: withAlpha(pal.glow, 0.1), at: 0.6 }, { color: withAlpha(pal.glow, 0), at: 1 }] }, blur: r1(u * 0.035), blendMode: 'screen' },
        { type: 'shape', name: 'rim glow', shape: 'ellipse', x: r1(c.x - p.width * 0.8), y: r1(c.y - p.height * 0.42), width: r1(p.width * 1.6), height: r1(p.height * 0.84), fill: { type: 'radial', cx: 0.5, cy: 0.5, stops: [{ color: withAlpha(pal.glow, 0.55), at: 0 }, { color: withAlpha(pal.glow, 0), at: 1 }] }, blur: r1(u * 0.05), blendMode: 'screen' },
        { type: 'shape', name: 'contact shadow', shape: 'ellipse', x: r1(c.x - p.width * 0.48), y: r1(p.y + p.height - u * 0.012), width: r1(p.width * 0.96), height: r1(u * 0.034), fill: 'rgba(0,0,0,0.75)', blur: r1(u * 0.014) },
        { type: 'shape', name: 'horizon', shape: 'rect', x: r1(c.x - p.width * 1.2), y: r1(p.y + p.height + u * 0.012), width: r1(p.width * 2.4), height: r1(Math.max(2, u * 0.0025)), fill: { type: 'linear', angle: 90, stops: [{ color: withAlpha(pal.glow, 0), at: 0 }, { color: withAlpha(pal.glow, 0.55), at: 0.5 }, { color: withAlpha(pal.glow, 0), at: 1 }] } },
      )
    },
  },
  'floating-layers': {
    prepare(ctx) {
      const { pal } = ctx
      ctx.frameColor = pal.dark ? '#1a1b20' : '#f7f7f9'
      ctx.deviceShadows = [shadow(0, ctx.u * 0.05, ctx.u * 0.13, withAlpha(mix(pal.accent, '#000000', 0.6), 0.22)), shadow(0, ctx.u * 0.01, ctx.u * 0.02, 'rgba(0,0,0,0.10)')]
      ctx.typo = { ...ctx.typo, weight: 650, trackingEm: -0.02, lineHeight: 1.1 }
    },
    atmosphere(ctx) {
      const { pal, u, W, H, random } = ctx
      const p = productBox(ctx)
      ctx.background = { type: 'gradient', gradient: { type: 'linear', angle: 160, stops: [{ color: pal.bg, at: 0 }, { color: mix(pal.bg, pal.bg2, 0.55), at: 0.6 }, { color: pal.bg2, at: 1 }] } }
      const orb = (x: number, y: number, size: number, color: string, blur: number, opacity: number) =>
        ({ type: 'shape', name: 'orb', shape: 'ellipse', x: r1(x - size / 2), y: r1(y - size / 2), width: r1(size), height: r1(size), fill: { type: 'radial', cx: 0.4, cy: 0.35, stops: [{ color, at: 0 }, { color: withAlpha(color, 0), at: 1 }] }, blur: r1(blur), opacity })
      ctx.back.push(
        orb(W * 0.1, H * 0.45, u * 0.85, withAlpha(pal.accent, 0.75), u * 0.06, 0.9),
        orb(W * 0.92, H * 0.78, u * 0.95, withAlpha(pal.accent2, 0.7), u * 0.07, 0.9),
        orb(W * 0.82, H * 0.2, u * 0.4, withAlpha(pal.glow, 0.8), u * 0.04, 0.85),
      )
      const panel = (x: number, y: number, w: number, h: number, alpha: number) => ({ type: 'shape', name: 'glass plane', shape: 'rect', x: r1(x), y: r1(y), width: r1(w), height: r1(h), cornerRadius: r1(u * 0.045), fill: pal.dark ? `rgba(255,255,255,${alpha * 0.4})` : `rgba(255,255,255,${alpha})`, backdropBlur: r1(u * 0.025), stroke: { width: r1(Math.max(1.5, u * 0.002)), color: pal.dark ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.85)' }, shadows: [shadow(0, u * 0.02, u * 0.05, 'rgba(20,20,40,0.08)')] })
      ctx.back.push(
        panel(p.x - p.width * 0.22, p.y + p.height * 0.12, p.width * 0.62, p.height * 0.5, 0.38),
        panel(p.x + p.width * 0.58, p.y + p.height * 0.4, p.width * 0.66, p.height * 0.46, 0.32),
      )
      // Crisp near orbs in front, only where they cannot touch the product.
      for (let i = 0; i < 6; i += 1) {
        const size = u * (0.025 + random() * 0.03)
        const x = ctx.m + random() * (W - 2 * ctx.m - size)
        const y = H * 0.25 + random() * (H * 0.7 - size)
        front(ctx, { type: 'shape', name: 'near orb', shape: 'ellipse', x: r1(x), y: r1(y), width: r1(size), height: r1(size), fill: { type: 'radial', cx: 0.35, cy: 0.3, stops: [{ color: '#ffffff', at: 0 }, { color: i % 2 ? pal.accent : pal.accent2, at: 1 }] }, shadows: [shadow(0, size * 0.25, size * 0.5, 'rgba(0,0,0,0.12)')] }, grow({ x, y, width: size, height: size }, size * 0.8))
      }
    },
  },
  'typography-driven': {
    prepare(ctx) {
      const { pal, req } = ctx
      const serif = req.combo.visualStyles.includes('editorial') || req.combo.visualStyles.includes('premium')
      ctx.frameColor = pal.dark ? '#e9e9ec' : '#111214'
      ctx.deviceShadows = [shadow(0, ctx.u * 0.03, ctx.u * 0.06, pal.dark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.16)')]
      ctx.typo = { ...ctx.typo, headlineFont: serif ? req.fonts.serif : req.fonts.display, weight: serif ? 600 : 850, trackingEm: serif ? -0.02 : -0.04, lineHeight: 0.98, scale: 1.75, color: pal.text, highlightLast: pal.accent }
      ctx.sk = { ...ctx.sk, title: { ...ctx.sk.title, height: ctx.sk.title.height * 1.05 } }
    },
    atmosphere(ctx) {
      const { pal, u, W, H, sk, req } = ctx
      ctx.background = { type: 'solid', color: pal.dark ? pal.bg : pal.paper, pattern: { kind: 'grain', color: pal.dark ? 'rgba(255,255,255,0.05)' : 'rgba(40,30,20,0.07)', size: 4 } }
      const p = productBox(ctx)
      const source = (req.text.eyebrow || req.text.headline || 'Aa').replace(/\n/g, ' ')
      const word = /[\u2e80-\u9fff]/.test(source) ? [...source.replace(/\s+/g, '')].slice(0, 2).join('') : (source.split(/\s+/).sort((a, b) => b.length - a.length)[0] ?? 'Aa').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 7)
      // Sized generously (heavy glyphs ~0.78em) so the echo stays on one line.
      const giant = fitFont(word, W - 2 * ctx.m, H * 0.26, { max: u * 0.6, min: u * 0.16, lineHeight: 0.9, factor: 0.78 })
      ctx.back.push({ type: 'text', name: 'outline echo', text: word, x: r1(ctx.m), y: r1(H - ctx.m - giant.size * 0.92), width: r1(W - 2 * ctx.m), style: { fontFamily: req.fonts.display, fontSize: giant.size, fontWeight: 900, color: 'transparent', lineHeight: 0.9, letterSpacing: r1(-giant.size * 0.03), stroke: { width: r1(Math.max(1.5, u * 0.003)), color: withAlpha(pal.text, 0.3) } } })
      const ruleY = Math.min(sk.title.y + sk.title.height + u * 0.01, p.y - u * 0.04)
      ctx.back.push({ type: 'shape', name: 'rule', shape: 'rect', x: r1(ctx.m), y: r1(ruleY), width: r1((p.x > W / 2 ? p.x - u * 0.05 : W - ctx.m) - ctx.m), height: r1(Math.max(2, u * 0.003)), fill: pal.text })
      if (sk.aux && !ctx.devicePlan) {
        const size = Math.round(u * 0.03)
        // Editorial structure: the supporting line moves into the side column under the index.
        const sub = ctx.text.find((layer) => layer['name'] === 'subheadline')
        if (sub) {
          sub['x'] = r1(sk.aux.x)
          sub['y'] = r1(sk.aux.y + size * 3)
          sub['width'] = r1(sk.aux.width)
          sub['style'] = { ...(sub['style'] as object), align: 'left' }
        }
        ctx.text.push({ type: 'text', name: 'index', text: req.series ? String(req.series.index + 1).padStart(2, '0') : '01', x: r1(sk.aux.x), y: r1(sk.aux.y), width: r1(sk.aux.width), style: { fontFamily: req.fonts.mono, fontSize: size * 2.2, fontWeight: 700, color: pal.accent, lineHeight: 1 } })
      }
    },
  },
  'product-sculpture': {
    prepare(ctx) {
      const { pal, sk, u } = ctx
      ctx.frameColor = pal.dark ? '#1b1c21' : '#e4e5e8'
      ctx.deviceShadows = [shadow(0, u * 0.03, u * 0.07, pal.dark ? 'rgba(0,0,0,0.5)' : 'rgba(30,30,40,0.22)')]
      ctx.typo = { ...ctx.typo, weight: pal.dark ? 500 : 600, trackingEm: -0.01, lineHeight: 1.1, scale: 0.9 }
      // Reserve the bottom of the hero zone for the plinth.
      ctx.sk = { ...sk, hero: { ...sk.hero, height: sk.hero.height * 0.84 } }
    },
    atmosphere(ctx) {
      const { pal, u, W, H, req } = ctx
      const p = productBox(ctx)
      const c = center(p)
      const plinthW = Math.min(W - ctx.m, p.width * 1.5)
      const capH = plinthW * 0.16
      const top = p.y + p.height - capH * 0.35
      const horizon = clamp((top + capH * 0.5) / H, 0.3, 0.95)
      const wall = pal.dark ? mix(pal.bg2, pal.bg, 0.3) : mix(pal.bg, '#ffffff', 0.4)
      const floor = pal.dark ? mix(pal.bg, '#000000', 0.3) : mix(pal.bg2, pal.bg, 0.35)
      ctx.background = { type: 'gradient', gradient: { type: 'linear', angle: 180, stops: [{ color: wall, at: 0 }, { color: mix(wall, floor, 0.4), at: horizon - 0.02 }, { color: floor, at: Math.min(1, horizon + 0.04) }, { color: mix(floor, '#000000', pal.dark ? 0.4 : 0.08), at: 1 }] } }
      const side = pal.dark ? mix(pal.surface, '#000000', 0.35) : mix(pal.bg2, '#000000', 0.12)
      const lit = pal.dark ? mix(pal.surface, '#ffffff', 0.12) : mix(pal.bg, '#ffffff', 0.6)
      const bodyH = Math.max(u * 0.08, H - top - capH / 2 - ctx.m * 0.2)
      ctx.back.push(
        { type: 'shape', name: 'key light', shape: 'ellipse', x: r1(c.x - p.width * 1.1), y: r1(p.y - p.height * 0.25), width: r1(p.width * 2.2), height: r1(p.height * 1.2), fill: { type: 'radial', cx: 0.42, cy: 0.35, stops: [{ color: pal.dark ? withAlpha(pal.glow, 0.32) : 'rgba(255,255,255,0.85)', at: 0 }, { color: 'rgba(255,255,255,0)', at: 1 }] }, blur: r1(u * 0.04) },
        { type: 'shape', name: 'plinth body', shape: 'rect', x: r1(c.x - plinthW / 2), y: r1(top + capH / 2), width: r1(plinthW), height: r1(bodyH), fill: { type: 'linear', angle: 90, stops: [{ color: side, at: 0 }, { color: lit, at: 0.42 }, { color: side, at: 1 }] } },
        { type: 'shape', name: 'plinth top', shape: 'ellipse', x: r1(c.x - plinthW / 2), y: r1(top), width: r1(plinthW), height: r1(capH), fill: { type: 'linear', angle: 180, stops: [{ color: mix(lit, '#ffffff', 0.25), at: 0 }, { color: lit, at: 1 }] }, stroke: { width: r1(Math.max(1, u * 0.0015)), color: withAlpha(pal.dark ? '#ffffff' : '#000000', 0.08) } },
        { type: 'shape', name: 'contact shadow', shape: 'ellipse', x: r1(c.x - p.width * 0.46), y: r1(p.y + p.height - capH * 0.18), width: r1(p.width * 0.92), height: r1(capH * 0.3), fill: 'rgba(0,0,0,0.45)', blur: r1(u * 0.012) },
      )
      if (!ctx.devicePlan) {
        if (ctx.has('perspective')) ctx.products.forEach((product) => { if (product.kind === 'device') product.layer['perspective'] = { rotateY: -14, rotateX: 4, distance: r1(p.height * 2.6) } })
        else ctx.degraded.push('Three-quarter turn skipped: perspective on a protected screenshot needs the user\'s permission.')
      }
    },
  },
  'feature-focus': {
    prepare(ctx) {
      const { pal, sk, W, u } = ctx
      const labelled = !usesPlanner(ctx.req) && !ctx.req.keepAllScreens && (ctx.req.text.features ?? []).filter(Boolean).length > 0
      if (labelled && !sk.aux) {
        // Leave a callout column beside the product.
        const share = W > ctx.H * 1.15 ? 0.5 : 0.66
        const onLeft = sk.side === 'left'
        const width = sk.hero.width * share
        ctx.sk = { ...sk, hero: { ...sk.hero, x: onLeft ? sk.hero.x : sk.hero.x + sk.hero.width - width, width }, side: onLeft ? 'left' : 'right' }
      } else if (labelled && sk.aux) {
        // Keep the auxiliary column clear of the product zone.
        const gap = u * 0.12
        const right = sk.hero.x > sk.aux.x
        ctx.sk = { ...sk, hero: right ? { ...sk.hero, x: Math.max(sk.hero.x, sk.aux.x + sk.aux.width + gap), width: sk.hero.x + sk.hero.width - Math.max(sk.hero.x, sk.aux.x + sk.aux.width + gap) } : { ...sk.hero, width: Math.min(sk.hero.width, sk.aux.x - gap - sk.hero.x) } }
      }
      ctx.frameColor = pal.dark ? '#202127' : '#1c1c1e'
      ctx.deviceShadows = [shadow(0, ctx.u * 0.035, ctx.u * 0.08, 'rgba(0,0,0,0.18)')]
      ctx.typo = { ...ctx.typo, weight: 750, trackingEm: -0.02, lineHeight: 1.08, highlightLast: pal.accent }
    },
    atmosphere(ctx) {
      const { pal, u, req, sk } = ctx
      const p = productBox(ctx)
      const c = center(p)
      ctx.background = { type: 'solid', color: pal.bg, pattern: { kind: 'dots', color: withAlpha(pal.text, 0.07), size: r1(u * 0.04) } }
      ctx.back.push({ type: 'shape', name: 'spotlight', shape: 'ellipse', x: r1(c.x - p.width * 1.0), y: r1(c.y - p.height * 0.55), width: r1(p.width * 2), height: r1(p.height * 1.1), fill: { type: 'radial', cx: 0.5, cy: 0.5, stops: [{ color: withAlpha(pal.accent, 0.28), at: 0 }, { color: withAlpha(pal.accent, 0), at: 1 }] }, blur: r1(u * 0.04) })
      if (req.keepAllScreens || ctx.devicePlan) return
      const features = (req.text.features ?? []).filter(Boolean).slice(0, 3)
      if (features.length === 0) {
        ctx.notes.push('Feature callouts need short labels (text.features); none were given, so only the spotlight is used.')
        return
      }
      const deviceOnRight = p.x + p.width / 2 > ctx.W / 2
      const size = Math.round(clamp(u * 0.03, 12, 64))
      const markerSize = size * 1.6
      const clearance = u * 0.03 + markerSize + u * 0.04
      const column: Rect = deviceOnRight
        ? { x: ctx.m, y: p.y, width: p.x - ctx.m - clearance, height: p.height }
        : { x: p.x + p.width + clearance, y: p.y, width: ctx.W - ctx.m - (p.x + p.width + clearance), height: p.height }
      void sk
      const chipW = Math.min(column.width, u * 0.42)
      if (chipW < u * 0.16) {
        ctx.notes.push('Not enough room beside the product for callouts; only the spotlight is used.')
        return
      }
      features.forEach((label, i) => {
        const y = p.y + p.height * (0.22 + i * 0.25)
        const chipX = deviceOnRight ? column.x : column.x + column.width - chipW
        const chipH = size * 1.35 * 2 + size * 1.1
        const chip = { x: chipX, y: y - chipH / 2, width: chipW, height: chipH }
        const ok = front(ctx, { type: 'text', name: `callout ${i + 1}`, text: label, x: r1(chip.x), y: r1(chip.y), width: r1(chip.width), style: { fontFamily: req.fonts.sans, fontSize: size, fontWeight: 650, color: pal.text, lineHeight: 1.35, verticalAlign: 'middle' }, box: { fill: pal.dark ? pal.surface : '#ffffff', padding: r1(size * 0.55), cornerRadius: r1(size * 0.7) }, shadows: [shadow(0, u * 0.008, u * 0.02, 'rgba(0,0,0,0.12)')] }, grow(chip, u * 0.01))
        if (!ok) return
        const markerX = deviceOnRight ? chip.x + chip.width + u * 0.012 : chip.x - u * 0.012 - markerSize
        front(ctx, { type: 'text', name: `marker ${i + 1}`, text: String(i + 1), x: r1(markerX), y: r1(y - markerSize / 2), width: r1(markerSize), height: r1(markerSize), style: { fontFamily: req.fonts.sans, fontSize: Math.round(size * 0.85), fontWeight: 800, color: '#ffffff', align: 'center', verticalAlign: 'middle', lineHeight: 1 }, box: { fill: pal.accent, padding: 0, cornerRadius: r1(markerSize / 2) } }, { x: markerX, y: y - markerSize / 2, width: markerSize, height: markerSize })
        const from = deviceOnRight ? markerX + markerSize + u * 0.008 : markerX - u * 0.008
        const to = deviceOnRight ? p.x - u * 0.035 : p.x + p.width + u * 0.035
        const left = Math.min(from, to)
        const width = Math.abs(to - from)
        if (width > u * 0.02) {
          front(ctx, { type: 'path', name: `leader ${i + 1}`, x: r1(left), y: r1(y - 2), width: r1(width), height: 4, d: 'M0 50 L100 50', stroke: { width: r1(Math.max(2, u * 0.0028)), color: pal.accent, dash: [r1(u * 0.008), r1(u * 0.008)], cap: 'round' } }, { x: left, y: y - 2, width, height: 4 })
          const dot = u * 0.014
          front(ctx, { type: 'shape', name: `leader end ${i + 1}`, shape: 'ellipse', x: r1((deviceOnRight ? to : to) - dot / 2), y: r1(y - dot / 2), width: r1(dot), height: r1(dot), fill: pal.accent }, { x: to - dot / 2, y: y - dot / 2, width: dot, height: dot })
        }
      })
    },
  },
  'creative-collage': {
    prepare(ctx) {
      const { pal } = ctx
      ctx.frameColor = '#1d1d1f'
      ctx.deviceShadows = [shadow(ctx.u * 0.008, ctx.u * 0.014, ctx.u * 0.012, 'rgba(40,30,20,0.28)')]
      ctx.typo = { ...ctx.typo, weight: 850, trackingEm: -0.02, lineHeight: 1.0, color: pal.ink }
    },
    atmosphere(ctx) {
      const { pal, u, W, H, random, req } = ctx
      const p = productBox(ctx)
      ctx.background = { type: 'solid', color: pal.bg, pattern: { kind: 'grain', color: 'rgba(90,60,30,0.12)', size: 4 } }
      const scrap = (x: number, y: number, w: number, h: number, color: string, rotation: number) => ({ type: 'path', name: 'paper scrap', x: r1(x), y: r1(y), width: r1(w), height: r1(h), d: tornPath(random), fill: color, rotation, shadows: [shadow(u * 0.004, u * 0.006, u * 0.008, 'rgba(60,40,20,0.18)')] })
      ctx.back.push(
        scrap(-W * 0.06, p.y + p.height * 0.18, W * 0.62, p.height * 0.5, mix(pal.accent, '#ffffff', 0.45), -6),
        scrap(W * 0.45, p.y + p.height * 0.48, W * 0.66, p.height * 0.42, mix(pal.accent2, '#ffffff', 0.35), 5),
      )
      const tape = (x: number, y: number, rotation: number) => ({ type: 'shape', name: 'tape', shape: 'rect', x: r1(x), y: r1(y), width: r1(u * 0.2), height: r1(u * 0.055), fill: 'rgba(255,250,235,0.62)', rotation, stroke: { width: 1, color: 'rgba(0,0,0,0.05)' } })
      ctx.back.push(tape(W * 0.06, p.y + p.height * 0.17, -32), tape(W * 0.83, p.y + p.height * 0.47, 28))
      // Cut-out headline: one boxed text per line, alternating colors, small rotations.
      const headline = (req.text.headline ?? 'Your headline').trim()
      const lines = headline.includes('\n') ? headline.split('\n') : headline.split(/\s+/).reduce<string[]>((acc, word) => {
        const last = acc[acc.length - 1]
        if (last !== undefined && (last + ' ' + word).length <= 14) acc[acc.length - 1] = `${last} ${word}`
        else acc.push(word)
        return acc
      }, []).slice(0, 4)
      const rect = ctx.sk.title
      const original = ctx.text.find((layer) => layer['name'] === 'headline')
      let y = original ? Number(original['y']) : rect.y
      const heavy = 0.8
      const fit = fitFont(lines.reduce((a, b) => (a.length >= b.length ? a : b), ''), rect.width * 0.8, (rect.y + rect.height - y) / Math.max(1, lines.length) / 1.6, { max: u * 0.11, min: u * 0.045, lineHeight: 1, factor: heavy })
      ctx.text = ctx.text.filter((layer) => layer['name'] !== 'headline')
      lines.forEach((line, i) => {
        const fill = i % 2 === 0 ? pal.ink : pal.accent
        ctx.text.push({ type: 'text', name: i === 0 ? 'headline' : `headline ${i + 1}`, text: line, x: r1(rect.x + (i % 2) * u * 0.04), y: r1(y), width: r1(Math.min(rect.width - (i % 2) * u * 0.04, lineWidth(line, fit.size, heavy) * 1.06 + fit.size * 0.6)), rotation: [-1.5, 1, -1, 1.5][i % 4], style: { fontFamily: req.fonts.display, fontSize: fit.size, fontWeight: 900, color: i % 2 === 0 ? '#ffffff' : pal.ink, lineHeight: 1.05 }, box: { fill, padding: r1(fit.size * 0.18), cornerRadius: 2 } })
        y += fit.size * 1.62
      })
      ctx.back.push({ type: 'path', name: 'scribble', x: r1(rect.x), y: r1(y + u * 0.005), width: r1(Math.min(rect.width * 0.55, u * 0.5)), height: r1(u * 0.04), d: wavePath(random, 4), stroke: { width: r1(Math.max(3, u * 0.006)), color: pal.accent2, cap: 'round' } })
      const sub = ctx.text.find((layer) => layer['name'] === 'subheadline')
      if (sub) sub['y'] = r1(y + u * 0.06)
      const stickerSize = u * 0.2
      const spots = [[W - ctx.m - stickerSize, ctx.sk.title.y], [W - ctx.m - stickerSize, p.y + p.height - stickerSize], [ctx.m, p.y + p.height - stickerSize]]
      for (const [x, y2] of spots) {
        const rect2 = { x: x!, y: y2!, width: stickerSize, height: stickerSize }
        if (front(ctx, { type: 'shape', name: 'sticker', shape: 'burst', x: r1(x!), y: r1(y2!), width: r1(stickerSize), height: r1(stickerSize), fill: pal.accent2, stroke: { width: r1(Math.max(2, u * 0.004)), color: pal.ink }, rotation: 12 }, rect2)) {
          if (req.text.eyebrow) front(ctx, { type: 'text', name: 'sticker text', text: req.text.eyebrow.slice(0, 8), x: r1(x!), y: r1(y2! + stickerSize * 0.38), width: r1(stickerSize), rotation: 12, style: { fontFamily: req.fonts.display, fontSize: Math.round(stickerSize * 0.16), fontWeight: 900, color: pal.ink, align: 'center', textTransform: 'uppercase', lineHeight: 1 } }, rect2)
          break
        }
      }
    },
  },
  'future-material': {
    prepare(ctx) {
      const { pal } = ctx
      ctx.frameColor = '#15161b'
      ctx.deviceShadows = [shadow(0, 0, ctx.u * 0.08, withAlpha(pal.glow, 0.35)), shadow(0, ctx.u * 0.03, ctx.u * 0.06, 'rgba(0,0,0,0.6)')]
      ctx.typo = { ...ctx.typo, weight: 700, trackingEm: -0.025, lineHeight: 1.04, color: pal.text, eyebrowColor: pal.glow, eyebrowFont: ctx.req.fonts.mono, fill: { type: 'linear', angle: 180, stops: [{ color: pal.text, at: 0.35 }, { color: mix(pal.glow, pal.text, 0.25), at: 1 }] } }
    },
    atmosphere(ctx) {
      const { pal, u, W, H } = ctx
      const p = productBox(ctx)
      const c = center(p)
      ctx.background = { type: 'gradient', gradient: { type: 'linear', angle: 180, stops: [{ color: pal.bg, at: 0 }, { color: pal.bg, at: 0.45 }, { color: pal.bg2, at: 1 }] }, pattern: { kind: 'grain', color: 'rgba(255,255,255,0.05)', size: 4 } }
      const horizon = clamp(p.y + p.height * 0.72, H * 0.45, H * 0.9)
      // Perspective grid floor: fan lines to a vanishing point plus receding horizontals.
      const vpx = c.x
      const lines: string[] = []
      for (let i = -8; i <= 8; i += 1) lines.push(`M${r1(50 + i * 1.5)} 0 L${r1(50 + i * 14)} 100`)
      for (let k = 1; k <= 7; k += 1) { const y = r1((k / 7) ** 2.1 * 100); lines.push(`M0 ${y} L100 ${y}`) }
      ctx.back.push({ type: 'path', name: 'grid floor', x: r1(vpx - W), y: r1(horizon), width: r1(W * 2), height: r1(H - horizon), d: lines.join(' '), stroke: { width: r1(Math.max(1, u * 0.0016)), color: withAlpha(pal.glow, 0.45) }, mask: { type: 'linear', angle: 180, stops: [{ at: 0, alpha: 0 }, { at: 0.35, alpha: 0.6 }, { at: 1, alpha: 1 }] } })
      ctx.back.push({ type: 'shape', name: 'iridescent glow', shape: 'ellipse', x: r1(c.x - p.width * 0.95), y: r1(c.y - p.height * 0.48), width: r1(p.width * 1.9), height: r1(p.height * 0.96), fill: { type: 'conic', angle: 30, cx: 0.5, cy: 0.5, stops: [{ color: pal.accent, at: 0 }, { color: pal.accent2, at: 0.33 }, { color: pal.glow, at: 0.66 }, { color: pal.accent, at: 1 }] }, blur: r1(u * 0.09), opacity: 0.55, blendMode: 'screen' })
      ctx.back.push({ type: 'shape', name: 'glass plane', shape: 'rect', x: r1(p.x - p.width * 0.28), y: r1(p.y + p.height * 0.1), width: r1(p.width * 1.56), height: r1(p.height * 0.7), cornerRadius: r1(u * 0.04), fill: 'rgba(255,255,255,0.05)', backdropBlur: r1(u * 0.02), stroke: { width: r1(Math.max(1, u * 0.0018)), color: 'rgba(255,255,255,0.22)' } })
      ctx.back.push({ type: 'path', name: 'light line', x: r1(-W * 0.1), y: r1(H * 0.18), width: r1(W * 1.2), height: r1(H * 0.5), d: 'M0 100 L100 0', stroke: { width: r1(Math.max(1.5, u * 0.0022)), color: withAlpha(pal.glow, 0.6) }, blur: 1, blendMode: 'plus-lighter' })
      if (!ctx.devicePlan) {
        if (ctx.has('perspective')) ctx.products.forEach((product) => { if (product.kind === 'device') product.layer['perspective'] = { rotateX: 8, rotateY: -10, distance: r1(p.height * 2.8) } })
        else ctx.degraded.push('Floating tilt skipped: perspective on a protected screenshot needs the user\'s permission.')
      }
    },
  },
  'neo-brutalism': {
    prepare(ctx) {
      const { pal, u } = ctx
      ctx.frameColor = '#111111'
      ctx.deviceShadows = [shadow(u * 0.022, u * 0.022, 0, '#111111')]
      const latin = !/[⺀-鿿]/.test(ctx.req.text.headline ?? '')
      ctx.typo = { ...ctx.typo, weight: 900, trackingEm: -0.03, lineHeight: 0.98, upper: latin, color: '#111111', subColor: '#111111', eyebrowColor: '#111111' }
    },
    atmosphere(ctx) {
      const { pal, u, W, H, sk } = ctx
      const p = productBox(ctx)
      ctx.background = { type: 'solid', color: pal.bg }
      const stroke = { width: r1(Math.max(3, u * 0.006)), color: '#111111' }
      if (sk.seam?.axis === 'y') ctx.back.push({ type: 'shape', name: 'color block', shape: 'rect', x: r1(-stroke.width), y: r1(sk.seam.at), width: r1(W + 2 * stroke.width), height: r1(H - sk.seam.at + stroke.width), fill: pal.bg2, stroke })
      else if (sk.seam?.axis === 'x') ctx.back.push({ type: 'shape', name: 'color block', shape: 'rect', x: r1(sk.seam.at), y: r1(-stroke.width), width: r1(W - sk.seam.at + stroke.width), height: r1(H + 2 * stroke.width), fill: pal.bg2, stroke })
      else ctx.back.push({ type: 'shape', name: 'color block', shape: 'rect', x: r1(p.x - u * 0.06), y: r1(p.y + p.height * 0.2), width: r1(p.width + u * 0.12), height: r1(p.height * 0.7), fill: pal.bg2, stroke, shadows: [shadow(u * 0.018, u * 0.018, 0, '#111111')] })
      const sub = ctx.text.find((layer) => layer['name'] === 'subheadline')
      if (sub) {
        sub['box'] = { fill: '#ffffff', padding: r1(u * 0.018), cornerRadius: 0, border: stroke }
        sub['shadows'] = [shadow(u * 0.012, u * 0.012, 0, '#111111')]
        sub['width'] = r1(Math.min(Number(sub['width']), u * 0.82))
      }
      const size = u * 0.22
      const spots: [number, number][] = [
        [W - ctx.m * 0.5 - size, ctx.m * 0.5], [W - ctx.m * 0.5 - size, sk.title.y + sk.title.height - size * 0.6],
        [ctx.m * 0.4, p.y + p.height * 0.55], [W - ctx.m * 0.4 - size, p.y + p.height * 0.62], [ctx.m * 0.4, H - ctx.m * 0.4 - size], [W - ctx.m * 0.4 - size, H - ctx.m * 0.4 - size],
      ]
      let placed = 0
      for (const [x, y] of spots) {
        const rect = { x, y, width: size, height: size }
        if (placed < 2 && front(ctx, { type: 'shape', name: 'sticker', shape: placed === 0 ? 'burst' : 'star', x: r1(x), y: r1(y), width: r1(size), height: r1(size), fill: placed === 0 ? '#fff35c' : '#ffffff', stroke, rotation: placed === 0 ? 10 : -8 }, rect)) {
          if (placed === 0 && ctx.req.text.eyebrow) front(ctx, { type: 'text', name: 'sticker text', text: ctx.req.text.eyebrow.slice(0, 8), x: r1(x), y: r1(y + size * 0.4), width: r1(size), rotation: 10, style: { fontFamily: ctx.req.fonts.display, fontSize: Math.round(size * 0.15), fontWeight: 900, color: '#111111', align: 'center', textTransform: 'uppercase', lineHeight: 1 } }, rect)
          placed += 1
        }
      }
      if (!ctx.devicePlan) {
        if (ctx.has('rotation')) ctx.products.forEach((product) => { product.layer['rotation'] = -4 })
        else ctx.degraded.push('Device kept upright: tilting a protected screenshot needs the user\'s rotation permission.')
      }
    },
  },
  'continuous-story': {
    prepare(ctx) {
      const { pal } = ctx
      ctx.frameColor = pal.dark ? '#1b1c21' : '#ffffff'
      ctx.deviceShadows = [shadow(0, ctx.u * 0.035, ctx.u * 0.09, withAlpha(mix(pal.accent, '#000000', 0.5), 0.25))]
      ctx.typo = { ...ctx.typo, weight: 750, trackingEm: -0.02, lineHeight: 1.06 }
    },
    atmosphere(ctx) {
      const { pal, u, W, H, req } = ctx
      const count = Math.max(1, req.series?.count ?? 3)
      const index = req.series?.index ?? 0
      const [h] = toHsl(pal.accent)
      const [h2] = toHsl(pal.accent2)
      const tone = (t: number) => pal.dark ? fromHsl(h + (h2 - h) * t, 0.45, 0.12 + 0.06 * t) : fromHsl(h + (h2 - h) * t, 0.55, 0.9 - 0.06 * t)
      ctx.background = { type: 'gradient', gradient: { type: 'linear', angle: 90, stops: [{ color: tone(index / count), at: 0 }, { color: tone((index + 1) / count), at: 1 }] } }
      // One ribbon across the whole series: each page shows its slice.
      const total = W * count
      const ribbon = (offsetY: number, amp: number, phase: number) => {
        const pts: string[] = []
        const steps = count * 6
        for (let i = 0; i <= steps; i += 1) {
          const x = (i / steps) * 100
          const y = 50 + Math.sin((i / steps) * Math.PI * 2 * count * 0.6 + phase) * amp
          pts.push(`${i === 0 ? 'M' : 'L'}${r1(x)} ${r1(y)}`)
        }
        return { d: pts.join(' '), y: offsetY }
      }
      const band = ribbon(H * 0.55, 38, 0.6)
      ctx.back.push({ type: 'path', name: 'story ribbon', x: r1(-index * W), y: r1(band.y - H * 0.3), width: r1(total), height: r1(H * 0.6), d: band.d, stroke: { width: r1(u * 0.07), color: withAlpha(pal.accent, pal.dark ? 0.45 : 0.32), cap: 'round', join: 'round' } })
      const thin = ribbon(H * 0.62, 30, 2.1)
      ctx.back.push({ type: 'path', name: 'story line', x: r1(-index * W), y: r1(thin.y - H * 0.3), width: r1(total), height: r1(H * 0.6), d: thin.d, stroke: { width: r1(Math.max(2, u * 0.006)), color: withAlpha(pal.accent2, 0.7), dash: [r1(u * 0.02), r1(u * 0.016)], cap: 'round' } })
      const size = Math.round(u * 0.028)
      ctx.text.push({ type: 'text', name: 'chapter', text: `${String(index + 1).padStart(2, '0')} / ${String(count).padStart(2, '0')}`, x: r1(W - ctx.m - u * 0.4), y: r1(ctx.m * 0.75), width: r1(u * 0.4), style: { fontFamily: req.fonts.mono, fontSize: size, fontWeight: 700, color: pal.muted, align: 'right', letterSpacing: r1(size * 0.1) } })
    },
  },
  'organic-art': {
    prepare(ctx) {
      const { pal, req } = ctx
      ctx.frameColor = pal.dark ? '#2a2724' : '#f6f1ea'
      ctx.deviceShadows = [shadow(0, ctx.u * 0.04, ctx.u * 0.1, withAlpha(mix(pal.accent, '#3a2a1a', 0.6), 0.22))]
      ctx.typo = { ...ctx.typo, headlineFont: req.fonts.serif, weight: 600, trackingEm: -0.015, lineHeight: 1.08 }
    },
    atmosphere(ctx) {
      const { pal, u, W, H, random } = ctx
      const p = productBox(ctx)
      ctx.background = { type: 'solid', color: pal.bg, pattern: { kind: 'grain', color: 'rgba(80,50,20,0.10)', size: 4 } }
      const blob = (x: number, y: number, w: number, h: number, color: string, rotation: number) => ({ type: 'path', name: 'organic form', x: r1(x), y: r1(y), width: r1(w), height: r1(h), d: blobPath(random, 8, 0.2), fill: color, rotation, blendMode: 'multiply' })
      ctx.back.push(
        blob(p.x - p.width * 0.45, p.y + p.height * 0.08, p.width * 1.5, p.height * 0.75, mix(pal.accent, '#ffffff', 0.55), 12),
        blob(p.x + p.width * 0.15, p.y + p.height * 0.45, p.width * 1.3, p.height * 0.62, mix(pal.accent2, '#ffffff', 0.5), -18),
        blob(-W * 0.18, H * 0.62, W * 0.55, W * 0.5, mix(pal.bg2, '#ffffff', 0.15), 0),
        blob(W * 0.72, -W * 0.12, W * 0.48, W * 0.42, mix(pal.accent, pal.bg2, 0.6), 30),
      )
      for (let i = 0; i < 3; i += 1) {
        ctx.back.push({ type: 'path', name: 'contour', x: r1(-W * 0.05), y: r1(H * (0.78 + i * 0.05)), width: r1(W * 1.1), height: r1(u * 0.06), d: wavePath(random, 3), stroke: { width: r1(Math.max(1.5, u * 0.0025)), color: withAlpha(pal.text, 0.16) } })
      }
    },
  },
}

function usesPlanner(req: ComposeRequest): boolean {
  const isCard = req.combo.presentation === 'card-stack' || req.combo.presentation === 'frameless-card'
  return Boolean(req.combo.deviceLayout || req.keepAllScreens && (req.items.length > 1 || isCard && req.display !== 'preserve'))
}

function reserveCopyAndDevices(ctx: Ctx, flip: boolean): void {
  // A fixed copy zone keeps device positions stable when the user changes fonts or colors.
  // The existing composition still chooses the title alignment and decorative structure.
  const { W, H, m, sk } = ctx
  if (W > H * 1.15) {
    const width = W * 0.30
    const split = width + 2 * m
    ctx.sk = {
      ...sk,
      title: { x: flip ? W - width - m : m, y: H * 0.16, width, height: H * 0.68 },
      hero: { x: flip ? m : split, y: m, width: W - m - split, height: H - 2 * m },
    }
  } else {
    ctx.sk = {
      ...sk,
      title: { x: m, y: m, width: W - 2 * m, height: H * 0.25 - m },
      hero: { x: m, y: H * 0.28, width: W - 2 * m, height: H * 0.72 - m },
    }
  }
}

function addDeviceDepth(ctx: Ctx): void {
  if (!ctx.devicePlan) return
  const { effective } = ctx.devicePlan.report
  const spatial = effective === 'floating-depth' || effective === 'isometric' || effective === 'layered-stack'
  for (const { rect: p } of ctx.products) {
    const width = p.width * (spatial ? 1.10 : 0.82)
    const height = Math.min(ctx.u * 0.072, p.height * 0.15)
    ctx.back.push({
      type: 'shape', name: 'device ground shadow', shape: 'ellipse',
      x: p.x + (p.width - width) / 2, y: p.y + p.height - height * 0.14, width, height,
      fill: ctx.pal.dark ? 'rgba(0,0,0,0.42)' : 'rgba(23,28,43,0.20)', blur: Math.min(ctx.u * 0.022, height * 0.38),
    })
    if (spatial) {
      ctx.back.push({
        type: 'shape', name: 'device depth plane', shape: 'rect',
        x: p.x - p.width * 0.085, y: p.y + p.height * 0.10, width: p.width * 1.17, height: p.height * 0.82,
        rotation: effective === 'isometric' ? -9 : 0,
        cornerRadius: Math.min(30, p.width * 0.10),
        fill: withAlpha(ctx.pal.accent, ctx.pal.dark ? 0.20 : 0.14),
      })
    }
  }
}

export function compose(req: ComposeRequest): ComposeResult {
  const W = req.width
  const H = req.height
  const u = Math.min(W, H)
  const m = Math.round(u * 0.07)
  const random = rng(req.seed)
  const flip = (req.series?.index ?? 0) % 2 === 1 && req.combo.composition !== 'panorama'
  const pal = req.palette
  const ctx: Ctx = {
    W, H, u, m, req, pal,
    sk: skeleton(req.combo.composition, W, H, m, flip),
    random,
    back: [], text: [], front: [], products: [], notes: [], degraded: [],
    background: { type: 'solid', color: pal.bg },
    has: (effect) => req.items.every((item) => !item.protected || item.grants.includes(effect)),
    typo: {
      headlineFont: req.fonts.display, bodyFont: req.fonts.sans, weight: 700, bodyWeight: 450, lineHeight: 1.08, trackingEm: -0.02, upper: false, scale: 1,
      color: pal.text, subColor: pal.muted, eyebrowColor: pal.accent,
    },
    frameColor: '#1c1c1e',
    deviceShadows: [],
    keepOut: () => keepOutOf(ctx),
  }
  if (req.items.length === 0) throw new Error('compose needs at least one screenshot')
  const primary = DIRECTIONS[req.combo.artDirection]
  primary.prepare(ctx)
  if (req.keepAllScreens && req.combo.visualStyles[0]) {
    const { headlineWeight, headlineScale } = VISUAL_STYLES[req.combo.visualStyles[0]].parameters
    ctx.typo = { ...ctx.typo, weight: clamp(ctx.typo.weight, ...headlineWeight), scale: clamp(ctx.typo.scale * 0.11, ...headlineScale) / 0.11 }
  }
  if (usesPlanner(req)) reserveCopyAndDevices(ctx, flip)
  placeProducts(ctx)
  const featureCopy = req.keepAllScreens || ctx.devicePlan ? (req.text.features ?? []).filter(Boolean).join(' · ') : ''
  if (featureCopy) ctx.req = { ...req, text: { ...req.text, subheadline: [req.text.subheadline, featureCopy].filter(Boolean).join('\n') } }
  addText(ctx)
  primary.atmosphere(ctx)
  if (req.combo.secondaryArtDirection && req.combo.secondaryArtDirection !== req.combo.artDirection) {
    // A secondary direction lends its atmosphere (light/material), not its structure, copy or ground.
    const secondary: Ctx = { ...ctx, back: [], text: [...ctx.text], front: ctx.front, degraded: ctx.degraded, notes: ctx.notes }
    DIRECTIONS[req.combo.secondaryArtDirection].atmosphere(secondary)
    ctx.back.push(...secondary.back.filter((layer) => layer['name'] !== 'outline echo' && layer['name'] !== 'color block'))
    if (secondary.background['pattern'] && !ctx.background['pattern']) ctx.background = { ...ctx.background, pattern: secondary.background['pattern'] }
  }
  addDeviceDepth(ctx)
  // Frosted glass (backdrop-filter) under a product changes how Chromium rasterizes the screenshot
  // above it, so the export gate would refuse the page: glass behind a product keeps its tint and
  // rim but not its blur.
  const zones = ctx.products.map((p) => grow(p.bounds ?? p.rect, ctx.u * 0.04))
  for (const layer of ctx.back) {
    if (layer['backdropBlur'] === undefined) continue
    const rect = { x: Number(layer['x']), y: Number(layer['y']), width: Number(layer['width']), height: Number(layer['height']) }
    if (zones.some((zone) => intersects(zone, rect))) delete layer['backdropBlur']
  }
  // Integer placement keeps screenshots on whole pixels (crisper, exact fidelity checks).
  for (const product of ctx.products) {
    for (const key of ['x', 'y', 'width'] as const) product.layer[key] = Math.round(Number(product.layer[key]))

  }
  return {
    background: ctx.background,
    layers: [...ctx.back, ...ctx.text, ...ctx.products.map((p) => p.layer), ...ctx.front],
    notes: ctx.notes,
    degraded: [...new Set(ctx.degraded)],
    productRects: ctx.products.map((p) => p.rect),
    ...(ctx.devicePlan ? { devicePlan: ctx.devicePlan } : {}),
  }
}
