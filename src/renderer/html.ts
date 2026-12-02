/**
 * Turns one page of the design model into a static HTML document.
 *
 * The document contains no script and loads nothing except assets and fonts
 * from the renderer's private origin (served from the project folder with a
 * hash check). Colors are schema-validated, font names are filtered, and all
 * text is escaped, so no project content can inject markup or CSS.
 */
import {
  deviceGeometryFor, imageContentRect, sourceAspect, layerSize,
  type AssetLookup, type Corners, type Rect,
} from '../engine/geometry.js'
import { cornerRadiusCap, isProtected } from '../engine/protection.js'
import { parseColor } from '../engine/color.js'
import type {
  Asset, Background, DeviceLayer, Fill, Gradient, ImageLayer, Layer, Mask, Page, PathLayer, Shadow, ShapeLayer, TextLayer,
} from '../engine/schema.js'

export const RENDER_ORIGIN = 'https://shotluma.invalid'

export type HtmlOptions = {
  /** 'layout' replaces protected asset pixels with labelled placeholders. */
  mode: 'full' | 'layout'
  /** Render only the protected pixels of this layer (fidelity reference). */
  isolateLayerId?: string
  /** Hide these layers (used by reference renders). */
  hiddenLayerIds?: string[]
  previewScale?: number
}

const px = (value: number) => `${Math.round(value * 1000) / 1000}px`

/** CSS border-radius for [top-left, top-right, bottom-right, bottom-left]. */
const cornersCss = (corners: Corners) => (corners.every((value) => value === corners[0]) ? px(corners[0]) : corners.map(px).join(' '))

export const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math'])

/** Splits a CSS family list and keeps only safe names. */
export function parseFamilies(list: string): string[] {
  return list
    .split(',')
    .map((part) => part.trim().replace(/^["']|["']$/g, '').trim())
    .filter((name) => /^[\p{L}\p{N} _.-]{1,120}$/u.test(name))
}

export const familyCss = (list: string) => {
  const families = parseFamilies(list)
  const css = families.map((name) => (GENERIC_FAMILIES.has(name.toLowerCase()) ? name : `'${name}'`))
  if (!families.some((name) => GENERIC_FAMILIES.has(name.toLowerCase()))) css.push('sans-serif')
  return css.join(', ')
}

const gradientCss = (gradient: Gradient) => {
  const stops = gradient.stops.map((stop) => `${stop.color} ${(stop.at * 100).toFixed(2)}%`).join(', ')
  const at = (cx: number, cy: number) => `${(cx * 100).toFixed(2)}% ${(cy * 100).toFixed(2)}%`
  switch (gradient.type) {
    case 'linear': return `linear-gradient(${gradient.angle}deg, ${stops})`
    case 'radial': return `radial-gradient(circle at ${at(gradient.cx, gradient.cy)}, ${stops})`
    case 'conic': return `conic-gradient(from ${gradient.angle}deg at ${at(gradient.cx, gradient.cy)}, ${stops})`
  }
}

const fillBackground = (fill: Fill) => (typeof fill === 'string' ? `background-color:${fill};` : `background-image:${gradientCss(fill)};`)

const shadowCss = (shadow: Shadow) => `${px(shadow.x)} ${px(shadow.y)} ${px(shadow.blur)} ${px(shadow.spread)} ${shadow.color}`
const dropShadowCss = (shadow: Shadow) => `drop-shadow(${px(shadow.x)} ${px(shadow.y)} ${px(shadow.blur / 2)} ${shadow.color})`

/** The layer's shadow plus its extra shadows (v2), in paint order. */
const shadowsOf = (layer: Layer): Shadow[] => [...(layer.shadow ? [layer.shadow] : []), ...(layer.shadows ?? [])]
const boxShadows = (layer: Layer) => shadowsOf(layer).map(shadowCss)
const dropShadows = (layer: Layer) => shadowsOf(layer).map(dropShadowCss).join(' ')

const maskCss = (mask: Mask) => {
  const stops = mask.stops.map((stop) => `rgba(0,0,0,${stop.alpha}) ${(stop.at * 100).toFixed(2)}%`).join(', ')
  const image = mask.type === 'linear'
    ? `linear-gradient(${mask.angle}deg, ${stops})`
    : `radial-gradient(circle at ${(mask.cx * 100).toFixed(2)}% ${(mask.cy * 100).toFixed(2)}%, ${stops})`
  return `-webkit-mask-image:${image};mask-image:${image};-webkit-mask-size:100% 100%;mask-size:100% 100%`
}

/** v2 layer effects applied on the layer box: blend mode, blur, alpha mask. */
function effectsCss(layer: Layer): string {
  const out: string[] = []
  if (layer.blendMode && layer.blendMode !== 'normal') out.push(`mix-blend-mode:${layer.blendMode}`)
  if (layer.blur && layer.blur > 0) out.push(`filter:blur(${px(layer.blur)})`)
  if (layer.mask) out.push(maskCss(layer.mask))
  return out.join(';')
}

/** Inline SVG film grain: deterministic fractal noise tinted with the pattern color (its alpha = strength). */
function grainHtml(id: string, pattern: NonNullable<Background['pattern']>): string {
  const [r, g, b, a] = parseColor(pattern.color) ?? [255, 255, 255, 0.12]
  const frequency = Math.min(2, Math.max(0.05, 2.6 / pattern.size)).toFixed(4)
  const k = (n: number) => (Math.round(n * 10000) / 10000).toString()
  return `<svg class="bg" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" preserveAspectRatio="none"><filter id="${id}" x="0" y="0" width="100%" height="100%">`
    + `<feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="2" seed="7" stitchTiles="stitch"/>`
    + `<feColorMatrix type="matrix" values="0 0 0 0 ${k(r / 255)} 0 0 0 0 ${k(g / 255)} 0 0 0 0 ${k(b / 255)} ${k(2.4 * a)} 0 0 0 ${k(-0.75 * a)}"/>`
    + `</filter><rect width="100%" height="100%" filter="url(#${id})"/></svg>`
}

function patternCss(pattern: NonNullable<Background['pattern']>): string {
  const size = px(pattern.size)
  const color = pattern.color
  switch (pattern.kind) {
    case 'grain':
      return ''
    case 'dots':
      return `background-image:radial-gradient(circle, ${color} 0 ${px(pattern.size * 0.06)}, transparent ${px(pattern.size * 0.07)});background-size:${size} ${size};`
    case 'grid':
      return `background-image:linear-gradient(${color} 1px, transparent 1px),linear-gradient(90deg, ${color} 1px, transparent 1px);background-size:${size} ${size};`
    case 'diagonal':
      return `background-image:repeating-linear-gradient(135deg, ${color} 0 2px, transparent 2px ${px(pattern.size / 2)});`
    case 'waves':
      return `background-image:radial-gradient(ellipse at 50% 100%, transparent 55%, ${color} 57%, transparent 61%);background-size:${size} ${px(pattern.size * 0.55)};`
  }
}

function backgroundHtml(page: Page, options: HtmlOptions, lookup: AssetLookup): string {
  const bg = page.background
  if (options.isolateLayerId) return ''
  const parts: string[] = []
  if (bg.type === 'solid') parts.push(`<div class="bg" style="background-color:${bg.color}"></div>`)
  if (bg.type === 'gradient') parts.push(`<div class="bg" style="background-image:${gradientCss(bg.gradient)}"></div>`)
  if (bg.type === 'image') {
    parts.push(`<div class="bg" style="background-color:${bg.color}"></div>`)
    const asset = lookup(bg.assetId)
    if (options.mode === 'layout' && isProtected(asset)) {
      parts.push(`<div class="bg ph"><span>background ${escapeHtml(bg.assetId)}</span></div>`)
    } else {
      parts.push(`<img class="bg" alt="" src="${RENDER_ORIGIN}/asset/${bg.assetId}" style="object-fit:${bg.fit};object-position:${(bg.position.x * 100).toFixed(2)}% ${(bg.position.y * 100).toFixed(2)}%">`)
    }
    if (bg.overlay && bg.overlayOpacity > 0) parts.push(`<div class="bg" style="${fillBackground(bg.overlay)}opacity:${bg.overlayOpacity}"></div>`)
  }
  if (bg.pattern) parts.push(bg.pattern.kind === 'grain' ? grainHtml(`grain-${page.id}`, bg.pattern) : `<div class="bg" style="${patternCss(bg.pattern)}"></div>`)
  return parts.join('')
}

function boxStyle(layer: Layer, size: { width: number; height: number }, autoHeight: boolean): string {
  const transforms: string[] = []
  if ((layer.type === 'image' || layer.type === 'device') && layer.perspective && (layer.perspective.rotateX !== 0 || layer.perspective.rotateY !== 0)) {
    transforms.push(`perspective(${px(layer.perspective.distance)}) rotateX(${layer.perspective.rotateX}deg) rotateY(${layer.perspective.rotateY}deg)`)
  }
  if (layer.rotation !== 0) transforms.push(`rotate(${layer.rotation}deg)`)
  return [
    `left:${px(layer.x)}`,
    `top:${px(layer.y)}`,
    `width:${px(size.width)}`,
    autoHeight ? '' : `height:${px(size.height)}`,
    layer.opacity !== 1 ? `opacity:${layer.opacity}` : '',
    transforms.length > 0 ? `transform:${transforms.join(' ')}` : '',
    layer.visible ? '' : 'display:none',
    effectsCss(layer),
  ].filter(Boolean).join(';')
}

function placeholder(label: string, rect: Rect, radius: number | string): string {
  return `<div class="ph" style="left:${px(rect.x)};top:${px(rect.y)};width:${px(rect.width)};height:${px(rect.height)};border-radius:${typeof radius === 'number' ? px(radius) : radius}"><span>${escapeHtml(label)}</span></div>`
}

/** Clip window + full-image draw rect for an image layer (relative to the layer box). */
export function imageDrawRects(layer: ImageLayer, asset: Asset, size: { width: number; height: number }): { clip: Rect; draw: Rect } {
  const crop = layer.crop ?? { x: 0, y: 0, width: 1, height: 1 }
  const aspect = sourceAspect(asset, layer.crop)
  if (layer.fit === 'fill') {
    const draw = { x: -crop.x * (size.width / crop.width), y: -crop.y * (size.height / crop.height), width: size.width / crop.width, height: size.height / crop.height }
    return { clip: { x: 0, y: 0, ...size }, draw }
  }
  const content = imageContentRect(size, aspect, layer.fit)
  const clip = layer.fit === 'cover' ? { x: 0, y: 0, ...size } : content
  const fullWidth = content.width / crop.width
  const fullHeight = content.height / crop.height
  const draw = {
    x: content.x - clip.x - crop.x * fullWidth,
    y: content.y - clip.y - crop.y * fullHeight,
    width: fullWidth,
    height: fullHeight,
  }
  return { clip, draw }
}

function imageHtml(layer: ImageLayer, size: { width: number; height: number }, lookup: AssetLookup, options: HtmlOptions): string {
  const asset = lookup(layer.assetId)
  if (!asset) return placeholder(`missing ${layer.assetId}`, { x: 0, y: 0, ...size }, 0)
  const { clip, draw } = imageDrawRects(layer, asset, size)
  const radius = Math.min(layer.cornerRadius, cornerRadiusCap(asset, clip))
  if (options.mode === 'layout' && isProtected(asset)) {
    return placeholder(`${asset.purpose} ${asset.id} ${asset.width}×${asset.height}`, clip, radius)
  }
  const shadows: string[] = []
  if (layer.border) shadows.push(`0 0 0 ${px(layer.border.width)} ${layer.border.color}`)
  const opaque = asset.mime === 'image/jpeg'
  const hasShadow = shadowsOf(layer).length > 0
  const wrapperShadow = hasShadow && opaque ? `box-shadow:${[...boxShadows(layer), ...shadows].join(',')};` : shadows.length > 0 ? `box-shadow:${shadows.join(',')};` : ''
  const filter = hasShadow && !opaque ? `filter:${dropShadows(layer)};` : ''
  return `<div class="clip" style="left:${px(clip.x)};top:${px(clip.y)};width:${px(clip.width)};height:${px(clip.height)};border-radius:${px(radius)};${wrapperShadow}${filter}">`
    + `<div class="clipin" style="border-radius:${px(radius)}">`
    + `<img alt="" data-protected-content="${isProtected(asset) ? layer.id : ''}" src="${RENDER_ORIGIN}/asset/${asset.id}" style="left:${px(draw.x)};top:${px(draw.y)};width:${px(draw.width)};height:${px(draw.height)}">`
    + '</div></div>'
}

/** Rough perceived lightness of a hex/rgb color (used to pick readable chrome text). */
function isLight(color: string): boolean {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})/i.exec(color)?.[1]
  const rgb = hex
    ? (hex.length === 3 ? hex.split('').map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)))
    : (/rgba?\(([^)]*)\)/.exec(color)?.[1] ?? '0,0,0').split(',').slice(0, 3).map(Number)
  const [r = 0, g = 0, b = 0] = rgb
  return 0.299 * r + 0.587 * g + 0.114 * b > 150
}

/** Smooth gradient through sampled edge colors (stops at segment centres). */
const edgeGradient = (direction: string, colors: string[]) =>
  `linear-gradient(${direction}, ${colors.map((color, i) => `${color} ${(((i + 0.5) / colors.length) * 100).toFixed(2)}%`).join(', ')})`

/**
 * Fills the band between a rounded display and an inset screenshot with the
 * screenshot's own sampled edge colors: side halves follow the left/right
 * columns, top/bottom strips follow the first/last rows. Only colors are used;
 * the screenshot pixels are never stretched or copied.
 */
function edgeBand(asset: Asset | undefined, g: ReturnType<typeof deviceGeometryFor>): string {
  const edges = asset?.edges
  if (!edges || g.cornerMode !== 'inset') return ''
  const d = g.display
  const inset = g.screen.x - d.x
  const strip = Math.max(inset + 1, 1)
  return `<div class="part" style="left:0;top:0;width:50%;height:100%;background:${edgeGradient('to bottom', edges.left)}"></div>`
    + `<div class="part" style="left:50%;top:0;width:50%;height:100%;background:${edgeGradient('to bottom', edges.right)}"></div>`
    + `<div class="part" style="left:0;top:0;width:100%;height:${px(strip)};background:${edgeGradient('to right', edges.top)}"></div>`
    + `<div class="part" style="left:0;bottom:0;top:auto;width:100%;height:${px(strip)};background:${edgeGradient('to right', edges.bottom)}"></div>`
}

const darken = (color: string) => `color-mix(in srgb, ${color} 62%, black)`

function deviceHtml(layer: DeviceLayer, lookup: AssetLookup, options: HtmlOptions): string {
  const g = deviceGeometryFor(layer, lookup)
  const o = layer.frameOptions
  const asset = layer.assetId ? lookup(layer.assetId) : undefined
  const radius = cornersCss(g.contentCorners)
  const bodyCorners = cornersCss(g.bodyCorners)
  const parts: string[] = []
  const body = g.body
  const unit = body.width
  if (layer.frame !== 'none') {
    const depthPx = Math.round(o.depth * 0.035 * unit)
    const shadows: string[] = []
    for (let i = 1; i <= depthPx; i += 1) shadows.push(`${i}px ${i}px 0 ${darken(o.color)}`)
    shadows.push(...boxShadows(layer))
    const rim = Math.max(1, unit * 0.004)
    parts.push(
      `<div class="part" style="left:${px(body.x)};top:${px(body.y)};width:${px(body.width)};height:${px(body.height)};border-radius:${bodyCorners};background:${o.color};`
      + `background-image:linear-gradient(135deg, rgba(255,255,255,0.10), rgba(255,255,255,0) 40%, rgba(0,0,0,0.12));`
      + `${shadows.length > 0 ? `box-shadow:${shadows.join(',')};` : ''}"></div>`,
      `<div class="part" style="left:${px(body.x)};top:${px(body.y)};width:${px(body.width)};height:${px(body.height)};border-radius:${bodyCorners};box-shadow:inset 0 0 0 ${px(rim)} rgba(255,255,255,0.14)"></div>`,
    )
    if (o.buttons && (layer.frame === 'phone' || layer.frame === 'tablet')) {
      const bw = Math.max(2, unit * 0.012)
      const button = (x: number, y: number, h: number) =>
        `<div class="part" style="left:${px(x)};top:${px(y)};width:${px(bw)};height:${px(h)};border-radius:${px(bw)};background:${darken(o.color)}"></div>`
      if (layer.frame === 'phone') {
        parts.push(button(body.x - bw * 0.7, body.height * 0.19, body.height * 0.06), button(body.x - bw * 0.7, body.height * 0.27, body.height * 0.06), button(body.x + body.width - bw * 0.3, body.height * 0.24, body.height * 0.1))
      } else {
        parts.push(button(body.x + body.width - bw * 0.3, body.height * 0.08, body.height * 0.06))
      }
    }
    if (g.toolbar) {
      const t = g.toolbar
      const chrome = o.chromeColor ?? '#2b2b2f'
      parts.push(`<div class="part" style="left:${px(t.x)};top:${px(t.y)};width:${px(t.width)};height:${px(t.height)};background:${chrome};border-radius:${px(g.bodyCorners[0])} ${px(g.bodyCorners[1])} 0 0"></div>`)
      const dot = t.height * 0.24
      ;['#ff5f57', '#febc2e', '#28c840'].forEach((color, index) => {
        parts.push(`<div class="part" style="left:${px(t.x + t.height * 0.45 + index * dot * 1.6)};top:${px(t.y + (t.height - dot) / 2)};width:${px(dot)};height:${px(dot)};border-radius:50%;background:${color}"></div>`)
      })
      if (layer.frame === 'browser') {
        const pillX = t.x + t.width * 0.22
        const pillW = t.width * 0.56
        const pillH = t.height * 0.56
        const light = isLight(chrome)
        const pillColors = light ? 'background:rgba(0,0,0,0.07);color:rgba(0,0,0,0.55)' : 'background:rgba(255,255,255,0.12);color:rgba(255,255,255,0.75)'
        parts.push(`<div class="part pill" style="left:${px(pillX)};top:${px(t.y + (t.height - pillH) / 2)};width:${px(pillW)};height:${px(pillH)};border-radius:${px(pillH / 2)};font-size:${px(pillH * 0.5)};${pillColors}">${escapeHtml(o.addressText ?? '')}</div>`)
      }
    }
    if (g.base) {
      const b = g.base
      parts.push(`<div class="part" style="left:${px(b.x)};top:${px(b.y)};width:${px(b.width)};height:${px(b.height)};border-radius:0 0 ${px(b.height * 0.9)} ${px(b.height * 0.9)};background:linear-gradient(${o.color}, ${darken(o.color)})"></div>`)
      parts.push(`<div class="part" style="left:${px(b.x + b.width * 0.42)};top:${px(b.y)};width:${px(b.width * 0.16)};height:${px(b.height * 0.32)};border-radius:0 0 ${px(b.height * 0.3)} ${px(b.height * 0.3)};background:${darken(o.color)}"></div>`)
    }
  } else if (shadowsOf(layer).length > 0) {
    parts.push(`<div class="part" style="left:${px(g.display.x)};top:${px(g.display.y)};width:${px(g.display.width)};height:${px(g.display.height)};border-radius:${cornersCss(g.displayCorners)};box-shadow:${boxShadows(layer).join(',')}"></div>`)
  }
  // Display. preserve (inset): rounded display with the screenshot fully inside it; the thin band
  // around it keeps realistic rounded corners without cutting any pixel. rounded (clip) / rectangle
  // (square): the screenshot fills the display; with a screenshot present the display paints nothing
  // of its own, so anti-aliased rounded corners blend with the body/canvas instead of a dark fringe.
  const d = g.display
  const filled = Boolean(asset) && g.cornerMode !== 'inset'
  const displayFill = o.screenColor ?? (filled ? 'transparent' : '#0b0b0c')
  parts.push(`<div class="part" style="left:${px(d.x)};top:${px(d.y)};width:${px(d.width)};height:${px(d.height)};border-radius:${cornersCss(g.displayCorners)};overflow:hidden;background:${displayFill}">${o.screenColor ? '' : edgeBand(asset, g)}</div>`)
  const s = g.screen
  const screenStyle = `left:${px(s.x)};top:${px(s.y)};width:${px(s.width)};height:${px(s.height)};border-radius:${radius};background:${displayFill}`
  if (!asset) {
    parts.push(`<div class="clip" style="${screenStyle}"><div class="ph" style="inset:0;width:auto;height:auto"><span>screen (no asset)</span></div></div>`)
  } else if (options.mode === 'layout' && isProtected(asset)) {
    parts.push(placeholder(`${asset.purpose} ${asset.id} ${asset.width}×${asset.height}`, s, radius))
  } else {
    parts.push(
      `<div class="clip" style="${screenStyle}"><div class="clipin" style="border-radius:${radius}">`
      + `<img alt="" data-protected-content="${isProtected(asset) ? layer.id : ''}" src="${RENDER_ORIGIN}/asset/${asset.id}" style="left:0;top:0;width:100%;height:100%">`
      + '</div></div>',
    )
  }
  return parts.join('')
}

function highlightHtml(layer: TextLayer): string {
  const text = layer.text
  const highlights = layer.highlights ?? []
  type Range = { start: number; end: number; index: number }
  const ranges: Range[] = []
  highlights.forEach((highlight, index) => {
    let from = 0
    for (;;) {
      const at = text.indexOf(highlight.text, from)
      if (at === -1) break
      const end = at + highlight.text.length
      if (!ranges.some((range) => at < range.end && end > range.start)) ranges.push({ start: at, end, index })
      from = end
    }
  })
  ranges.sort((a, b) => a.start - b.start)
  let html = ''
  let cursor = 0
  for (const range of ranges) {
    html += escapeHtml(text.slice(cursor, range.start))
    const h = highlights[range.index]!
    const styles: string[] = []
    if (h.color) styles.push(`color:${h.color}`)
    if (h.backgroundColor) styles.push(`background-color:${h.backgroundColor}`)
    if (h.bold) styles.push('font-weight:800')
    if (h.italic) styles.push('font-style:italic')
    if (h.underline) styles.push('text-decoration:underline')
    if (h.fontFamily) styles.push(`font-family:${familyCss(h.fontFamily)}`)
    if (h.paddingX !== undefined || h.paddingY !== undefined) styles.push(`padding:${px(h.paddingY ?? 0)} ${px(h.paddingX ?? 0)}`)
    if (h.cornerRadius !== undefined) styles.push(`border-radius:${px(h.cornerRadius)}`)
    if (h.opacity !== undefined) styles.push(`opacity:${h.opacity}`)
    styles.push('box-decoration-break:clone;-webkit-box-decoration-break:clone')
    html += `<span style="${styles.join(';')}">${escapeHtml(text.slice(range.start, range.end))}</span>`
    cursor = range.end
  }
  html += escapeHtml(text.slice(cursor))
  return html
}

function textHtml(layer: TextLayer): string {
  const s = layer.style
  const box = layer.box
  const decorations: string[] = []
  if (s.stroke && s.stroke.width > 0) decorations.push(`-webkit-text-stroke:${px(s.stroke.width)} ${s.stroke.color};paint-order:stroke fill`)
  // Gradient glyph fill (v2): background clipped to the text. text-shadow would paint above a
  // clipped background, so with a fill the text shadow becomes a drop-shadow filter instead.
  if (s.fill) decorations.push(`background-image:${gradientCss(s.fill)};-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent`)
  if (s.textShadow && !s.fill) decorations.push(`text-shadow:${px(s.textShadow.x)} ${px(s.textShadow.y)} ${px(s.textShadow.blur)} ${s.textShadow.color}`)
  if (s.writingMode === 'vertical') decorations.push('writing-mode:vertical-rl;text-orientation:mixed')
  const justify = s.verticalAlign === 'middle' ? 'center' : s.verticalAlign === 'bottom' ? 'flex-end' : 'flex-start'
  const filters = [dropShadows(layer), s.fill && s.textShadow ? dropShadowCss(s.textShadow) : ''].filter(Boolean).join(' ')
  const boxStyles = [
    box?.fill ? fillBackground(box.fill) : '',
    box ? `padding:${px(box.padding)};border-radius:${px(box.cornerRadius)};` : '',
    box?.border ? `box-shadow:inset 0 0 0 ${px(box.border.width)} ${box.border.color};` : '',
    filters ? `filter:${filters};` : '',
    `justify-content:${justify};`,
  ].join('')
  const textStyle = [
    `font-family:${familyCss(s.fontFamily)}`,
    `font-size:${px(s.fontSize)}`,
    `font-weight:${s.fontWeight}`,
    `font-style:${s.italic ? 'italic' : 'normal'}`,
    `color:${s.color}`,
    `text-align:${s.align}`,
    `line-height:${s.lineHeight}`,
    `letter-spacing:${px(s.letterSpacing)}`,
    `text-transform:${s.textTransform}`,
    s.underline ? 'text-decoration:underline' : '',
    ...decorations,
  ].filter(Boolean).join(';')
  return `<div class="tbox" style="${boxStyles}"><div class="T" style="${textStyle}">${highlightHtml(layer)}</div></div>`
}

/** Unscaled shape paths from upstream Shotluma (MIT), drawn in a 100×100 box. */
const SHAPE_PATHS: Partial<Record<ShapeLayer['shape'], string>> = {
  triangle: '<polygon points="50,6 95,91 5,91"/>',
  diamond: '<polygon points="50,3 97,50 50,97 3,50"/>',
  star: '<polygon points="50,3 61,35 95,35 68,55 78,89 50,69 22,89 32,55 5,35 39,35"/>',
  burst: '<polygon points="50,2 58,21 73,7 74,28 94,19 83,38 99,46 79,53 93,70 72,66 72,88 57,73 49,98 41,76 25,91 26,69 5,79 17,60 0,51 21,45 6,28 28,32 27,10 43,25"/>',
  spark: '<path d="M50 2C54 31 68 46 98 50C68 54 54 69 50 98C46 69 32 54 2 50C32 46 46 31 50 2Z"/>',
  blob: '<path d="M84 18C96 31 91 52 85 70C79 88 61 98 43 93C25 89 7 76 8 56C9 36 22 12 43 7C58 3 73 7 84 18Z"/>',
  arch: '<path d="M11 94V51C11 23 28 6 50 6C72 6 89 23 89 51V94H67V52C67 38 60 29 50 29C40 29 33 38 33 52V94H11Z"/>',
}
const STROKE_PATHS: Partial<Record<ShapeLayer['shape'], string>> = {
  line: '<path d="M2 50H98"/>',
  arrow: '<path d="M4 50H90M68 22L92 50L68 78"/>',
  wave: '<path d="M2 54C14 24 26 24 38 54S62 84 74 54S88 24 98 50"/>',
  ring: '<ellipse cx="50" cy="50" rx="44" ry="44"/>',
}

/**
 * SVG paint for a fill. SVG has no conic gradient, so a conic fill returns `conic`: the caller
 * paints the geometry as a clip path over an HTML conic-gradient (foreignObject), no network.
 */
function svgGradient(id: string, fill: Fill): { defs: string; paint: string; conic?: string } {
  if (typeof fill === 'string') return { defs: '', paint: fill }
  const stops = fill.stops.map((stop) => `<stop offset="${stop.at}" stop-color="${stop.color}"/>`).join('')
  if (fill.type === 'linear') {
    const rad = ((fill.angle - 90) * Math.PI) / 180
    const x = Math.cos(rad) / 2
    const y = Math.sin(rad) / 2
    return { defs: `<linearGradient id="${id}" x1="${0.5 - x}" y1="${0.5 - y}" x2="${0.5 + x}" y2="${0.5 + y}">${stops}</linearGradient>`, paint: `url(#${id})` }
  }
  if (fill.type === 'conic') return { defs: '', paint: 'none', conic: gradientCss(fill) }
  return { defs: `<radialGradient id="${id}" cx="${fill.cx}" cy="${fill.cy}" r="0.7">${stops}</radialGradient>`, paint: `url(#${id})` }
}

/** Closed geometry filled with a conic gradient: clip path + foreignObject (inline, nothing loaded). */
function conicFill(id: string, geometry: string, width: number, height: number, css: string): string {
  return `<defs><clipPath id="${id}">${geometry}</clipPath></defs><foreignObject x="0" y="0" width="${width}" height="${height}" clip-path="url(#${id})">`
    + `<div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%;background-image:${css}"></div></foreignObject>`
}

function shapeHtml(layer: ShapeLayer): string {
  const drop = dropShadows(layer)
  const shadow = drop ? `filter:${drop};` : ''
  if (layer.shape === 'rect' || layer.shape === 'ellipse' || layer.shape === 'pill') {
    const radius = layer.shape === 'ellipse' ? '50%' : layer.shape === 'pill' ? px(Math.min(layer.width, layer.height) / 2) : px(layer.cornerRadius)
    const shadows = [...boxShadows(layer), ...(layer.stroke && layer.stroke.width > 0 ? [`inset 0 0 0 ${px(layer.stroke.width)} ${layer.stroke.color}`] : [])]
    const backdrop = layer.backdropBlur ? `-webkit-backdrop-filter:blur(${px(layer.backdropBlur)});backdrop-filter:blur(${px(layer.backdropBlur)});` : ''
    return `<div class="fill" style="${fillBackground(layer.fill)}border-radius:${radius};${shadows.length > 0 ? `box-shadow:${shadows.join(',')};` : ''}${backdrop}"></div>`
  }
  const gradient = svgGradient(`g-${layer.id}`, layer.fill)
  const strokeOnly = STROKE_PATHS[layer.shape]
  if (strokeOnly) {
    const width = layer.stroke?.width ?? Math.max(2, Math.min(layer.width, layer.height) * 0.08)
    const color = layer.stroke?.color ?? (gradient.conic ? '#888888' : gradient.paint)
    return `<svg class="fill" viewBox="0 0 100 100" preserveAspectRatio="none" style="overflow:visible;${shadow}"><defs>${gradient.defs}</defs>`
      + `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke">${strokeOnly.replace('/>', ' vector-effect="non-scaling-stroke"/>')}</g></svg>`
  }
  const stroke = layer.stroke && layer.stroke.width > 0 ? ` stroke="${layer.stroke.color}" stroke-width="${layer.stroke.width}" stroke-linejoin="round"` : ''
  const shape = (SHAPE_PATHS[layer.shape] ?? '').replace('/>', ` vector-effect="non-scaling-stroke"/>`)
  if (gradient.conic) {
    return `<svg class="fill" viewBox="0 0 100 100" preserveAspectRatio="none" style="overflow:visible;${shadow}">${conicFill(`c-${layer.id}`, SHAPE_PATHS[layer.shape] ?? '', 100, 100, gradient.conic)}`
      + `${stroke ? `<g fill="none"${stroke}>${shape}</g>` : ''}</svg>`
  }
  return `<svg class="fill" viewBox="0 0 100 100" preserveAspectRatio="none" style="overflow:visible;${shadow}"><defs>${gradient.defs}</defs><g fill="${gradient.paint}"${stroke}>${shape}</g></svg>`
}

/** Free vector path (v2). Path data is schema-restricted to commands and numbers. */
function pathHtml(layer: PathLayer): string {
  const drop = dropShadows(layer)
  const { width: vw, height: vh } = layer.viewBox
  const gradient = layer.fill ? svgGradient(`g-${layer.id}`, layer.fill) : { defs: '', paint: 'none' as string, conic: undefined }
  const s = layer.stroke
  const strokeAttrs = s && s.width > 0
    ? ` stroke="${s.color}" stroke-width="${s.width}" stroke-linecap="${s.cap}" stroke-linejoin="${s.join}"${s.dash && s.dash.length > 0 ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''} vector-effect="non-scaling-stroke"`
    : ''
  const open = `<svg class="fill" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" style="overflow:visible;${drop ? `filter:${drop};` : ''}">`
  if (gradient.conic) {
    return `${open}${conicFill(`c-${layer.id}`, `<path d="${layer.d}" clip-rule="${layer.fillRule}"/>`, vw, vh, gradient.conic)}`
      + `${strokeAttrs ? `<path d="${layer.d}" fill="none"${strokeAttrs}/>` : ''}</svg>`
  }
  return `${open}<defs>${gradient.defs}</defs><path d="${layer.d}" fill="${gradient.paint}" fill-rule="${layer.fillRule}"${strokeAttrs}/></svg>`
}

function layerHtml(layer: Layer, lookup: AssetLookup, options: HtmlOptions): string {
  const size = layerSize(layer, lookup)
  const hidden = options.hiddenLayerIds?.includes(layer.id) ? 'visibility:hidden;' : ''
  const autoHeight = layer.type === 'text' && layer.height === undefined
  const style = boxStyle(layer, size, autoHeight)
  const open = `<div class="L L-${layer.type}" data-layer-id="${layer.id}" style="${hidden}${style}">`
  switch (layer.type) {
    case 'group':
      return `${open}${layer.children.map((child) => layerHtml(child, lookup, options)).join('')}</div>`
    case 'image':
      return `${open}${imageHtml(layer, size, lookup, options)}</div>`
    case 'device':
      return `${open}${deviceHtml(layer, lookup, options)}</div>`
    case 'text':
      return `${open}${textHtml(layer)}</div>`
    case 'shape':
      return `${open}${shapeHtml(layer)}</div>`
    case 'path':
      return `${open}${pathHtml(layer)}</div>`
  }
}

const FONT_FORMAT: Record<string, string> = { 'font/ttf': 'truetype', 'font/otf': 'opentype', 'font/woff': 'woff', 'font/woff2': 'woff2' }

export function buildPageHtml(page: Page, assets: Asset[], options: HtmlOptions): string {
  const map = new Map(assets.map((asset) => [asset.id, asset]))
  const lookup: AssetLookup = (id) => map.get(id)
  const fontFaces = assets
    .filter((asset) => asset.purpose === 'font' && asset.fontFamily && !asset.replacedBy)
    .map((asset) => `@font-face{font-family:"${asset.fontFamily}";src:url(${RENDER_ORIGIN}/font/${asset.id}) format("${FONT_FORMAT[asset.mime] ?? 'truetype'}");font-display:block}`)
    .join('\n')
  const isolate = options.isolateLayerId
    // Reference render for the fidelity check: only this layer's protected pixels. Other layers stay
    // in the tree at near-zero opacity (not hidden), so effects such as blend modes keep Chromium on
    // the same compositing path as the final render; a layer drawn over the screenshot still differs by 99% of its strength.
    ? `#canvas .bg{visibility:hidden !important}`
      + `#canvas .L:not([data-layer-id="${options.isolateLayerId}"]):not(:has([data-layer-id="${options.isolateLayerId}"])){opacity:0.01 !important}`
      + `#canvas [data-layer-id="${options.isolateLayerId}"] *{visibility:hidden !important}`
      + `#canvas img[data-protected-content="${options.isolateLayerId}"]{visibility:visible !important}`
    : ''
  const css = `
${fontFaces}
html,body{margin:0;padding:0;background:transparent;width:${page.width}px;height:${page.height}px;overflow:hidden}
#canvas{position:relative;width:${page.width}px;height:${page.height}px;overflow:hidden;isolation:isolate}
${options.previewScale ? `#canvas{transform:scale(${options.previewScale});transform-origin:top left}` : ''}
.bg{position:absolute;inset:0;width:100%;height:100%;display:block}
.L{position:absolute;box-sizing:border-box;transform-origin:50% 50%}
.L-text{display:flex}
.tbox{box-sizing:border-box;width:100%;min-height:100%;display:flex;flex-direction:column}
.T{white-space:pre-wrap;overflow-wrap:break-word;word-break:normal;line-break:strict;font-kerning:normal;text-rendering:geometricPrecision;-webkit-font-smoothing:antialiased}
.part,.clip,.ph,.fill{position:absolute;box-sizing:border-box}
.fill{inset:0;width:100%;height:100%}
.clipin{position:absolute;inset:0;overflow:hidden}
.clip img,.clipin img{position:absolute;display:block;max-width:none;max-height:none;image-rendering:auto}
.pill{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden}
.ph{background:repeating-linear-gradient(45deg,#cfd6e0 0 14px,#e3e8ef 14px 28px);outline:2px dashed #7b8798;outline-offset:-2px;display:flex;align-items:center;justify-content:center;overflow:hidden;inset:auto}
.ph span{font:600 max(12px,1.2vmin)/1.2 system-ui,sans-serif;color:#334155;background:rgba(255,255,255,0.85);padding:4px 8px;border-radius:6px;text-align:center}
${isolate}`
  return `<!doctype html><html><head><meta charset="utf-8">`
    + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${RENDER_ORIGIN}; font-src ${RENDER_ORIGIN}; style-src 'unsafe-inline'">`
    + `<style>${css}</style></head><body><div id="canvas">${backgroundHtml(page, options, lookup)}`
    + `${page.layers.map((layer) => layerHtml(layer, lookup, options)).join('')}</div></body></html>`
}
