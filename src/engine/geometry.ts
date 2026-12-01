/**
 * Pure geometry shared by the operations, layout engine, validator and renderer.
 * Keeping device/image math here (and only here) guarantees that what the
 * validator checks is exactly what the renderer draws.
 */
import { SCREEN_DISPLAYS, type Asset, type DeviceLayer, type ImageLayer, type Layer, type Page, type ScreenDisplay, type TextLayer } from './schema.js'

export { SCREEN_DISPLAYS, type ScreenDisplay }

export type Rect = { x: number; y: number; width: number; height: number }
export type Point = { x: number; y: number }

// ---------------------------------------------------------------------------
// Device frames (program drawn, no bitmap overlays)
// ---------------------------------------------------------------------------

/** Corner radii in CSS order: top-left, top-right, bottom-right, bottom-left. */
export type Corners = [number, number, number, number]

export type DeviceGeometry = {
  width: number
  height: number
  /** Body (the part with the bezel) relative to the layer origin. */
  body: Rect
  /** Largest body corner radius (see bodyCorners). */
  bodyRadius: number
  bodyCorners: Corners
  /** Display area (filled with screenColor) relative to the layer origin. */
  display: Rect
  /** Largest display corner radius (see displayCorners). */
  displayRadius: number
  displayCorners: Corners
  /** Screenshot rectangle relative to the layer origin. Its aspect equals the screenshot aspect. */
  screen: Rect
  /** Largest corner radius applied to the screenshot pixels themselves (0 = nothing is cut). */
  contentRadius: number
  contentCorners: Corners
  cornerMode: 'inset' | 'clip' | 'square'
  /** Effective user-facing presentation. Legacy screenCorners "clip" reports "rounded". */
  screenDisplay: ScreenDisplay
  /** Radius the presentation asked for on the screenshot before the protection cap. */
  requestedContentRadius: number
  /** True when the protection policy reduced the screenshot corner radius. */
  capped: boolean
  /** Laptop base, relative to the layer origin. */
  base?: Rect
  /** Browser/window toolbar, relative to the layer origin. */
  toolbar?: Rect
}

type FrameSpec = {
  bezel: number
  top?: number
  bottom?: number
  /** Outer body corner radius as a fraction of the body width (display radius = body radius − bezel). */
  radius: number
  toolbar?: number
}

const FRAME_SPECS: Record<DeviceLayer['frame'], FrameSpec> = {
  none: { bezel: 0, radius: 0 },
  thin: { bezel: 0.01, radius: 0.055 },
  phone: { bezel: 0.02, radius: 0.115 },
  tablet: { bezel: 0.03, radius: 0.058 },
  laptop: { bezel: 0.022, top: 0.032, bottom: 0.04, radius: 0.03 },
  browser: { bezel: 0, radius: 0.012, toolbar: 0.05 },
  window: { bezel: 0, radius: 0.01, toolbar: 0.034 },
}

const LAPTOP_BASE_WIDTH_RATIO = 1.16
const LAPTOP_BASE_HEIGHT_RATIO = 0.034

/** Inset that keeps a rectangle's corner inside a quarter circle of radius r: r·(1 − 1/√2). */
export const CORNER_INSET = 1 - Math.SQRT1_2

/** Default rounding allowed on a protected screenshot in clip mode without the cornerRadius grant. */
export const DEFAULT_CORNER_RATIO = 0.03

/**
 * Real display corner radius as a fraction of the screen's shorter side, by device class.
 * Current phones use large continuous corners (~13–14% of the short side); tablets ~2–3%;
 * laptop lids round only the top corners slightly. Generic values, not any one device model.
 */
export const REAL_DISPLAY_RATIO = { phone: 0.135, tablet: 0.03, laptop: 0.012 } as const

/** Fraction of the geometric limit used so a sliver of bezel stays visible at the corners. */
const BEZEL_VISIBLE = 0.75

const isPhoneAspect = (aspect: number) => aspect < 0.62 || aspect > 1 / 0.62

export type CornerPolicy = {
  /** Overrides frameOptions.screenCorners (low-level knob; ignored when screenDisplay is set). */
  mode?: 'inset' | 'clip'
  /** Max clip radius as a fraction of the screenshot's shorter side (Infinity = unlimited). */
  clipCapRatio?: number
}

type FrameOptions = Partial<DeviceLayer['frameOptions']>

/** Effective presentation: screenDisplay wins; otherwise the legacy screenCorners knob ("clip" = legacy clip). */
export function resolveScreenDisplay(options: FrameOptions = {}, policy: CornerPolicy = {}): ScreenDisplay | 'clip' {
  if (options.screenDisplay) return options.screenDisplay
  const mode = policy.mode ?? (options.screenCorners === 'clip' ? 'clip' : 'inset')
  return mode === 'clip' ? 'clip' : 'preserve'
}

const uniform = (r: number): Corners => [r, r, r, r]
const maxOf = (corners: Corners) => Math.max(...corners)

/**
 * Program-drawn frame geometry with concentric corners.
 *
 * - preserve (default; screenCorners auto/inset): realistically rounded display, screenshot placed
 *   just inside it, so its square corners fall within the rounded display and no pixel is cut.
 * - rectangle: square display, the screenshot fills it edge to edge, nothing cut; the body keeps
 *   rounded outer corners only as far as the bezel can hide the display's square corners.
 * - rounded: the real-device display radius is applied to the screenshot itself (clip mechanism),
 *   capped by the protection policy.
 * - legacy screenCorners "clip": like rounded but with the frame's concentric radius (unchanged
 *   from 0.2.x so existing projects render identically).
 */
export function deviceGeometry(
  frame: DeviceLayer['frame'],
  width: number,
  screenAspect: number,
  options: FrameOptions = {},
  policy: CornerPolicy = {},
): DeviceGeometry {
  const spec = FRAME_SPECS[frame]
  const aspect = screenAspect > 0 ? screenAspect : 9 / 19.5
  const toolbarFrame = frame === 'browser' || frame === 'window'
  const bodyWidth = frame === 'laptop' ? width / LAPTOP_BASE_WIDTH_RATIO : width
  const bezelRatio = options.bezel ?? spec.bezel
  const side = bezelRatio * bodyWidth
  const top = (frame === 'laptop' ? (options.bezel ?? spec.top ?? spec.bezel) : bezelRatio) * bodyWidth
  const bottom = (frame === 'laptop' ? (options.bezel ?? spec.bottom ?? spec.bezel) : bezelRatio) * bodyWidth
  const toolbar = (spec.toolbar ?? 0) * bodyWidth
  const displayWidth = bodyWidth - 2 * side
  const outerRadius = (options.cornerRadius ?? spec.radius) * bodyWidth
  const concentric = Math.max(0, Math.min(options.screenRadius ?? (toolbarFrame ? 0 : outerRadius - side), displayWidth / 2))
  const presentation = resolveScreenDisplay(options, policy)
  const shortSide = Math.min(displayWidth, displayWidth / aspect)
  const cap = (policy.clipCapRatio ?? Number.POSITIVE_INFINITY) * shortSide
  const explicitBody = options.cornerRadius !== undefined || toolbarFrame

  let inset = 0
  let displayCorners: Corners
  let contentCorners: Corners = uniform(0)
  let requested = 0
  let cornerMode: DeviceGeometry['cornerMode']
  let bodyCorners: Corners

  if (presentation === 'preserve') {
    cornerMode = 'inset'
    inset = concentric * CORNER_INSET
    displayCorners = toolbarFrame ? [0, 0, outerRadius, outerRadius] : uniform(concentric)
    bodyCorners = uniform(explicitBody ? outerRadius : side > 0 ? concentric + side : concentric)
  } else if (presentation === 'clip') {
    // 0.2.x clip behaviour, kept unchanged for existing projects.
    cornerMode = 'clip'
    const r = Math.min(concentric, cap)
    requested = concentric
    displayCorners = toolbarFrame ? [0, 0, outerRadius, outerRadius] : uniform(r)
    contentCorners = uniform(r)
    bodyCorners = uniform(explicitBody ? outerRadius : side > 0 ? r + side : r)
  } else if (presentation === 'rectangle') {
    cornerMode = 'square'
    displayCorners = uniform(0)
    // A square display stays inside the body only while body radius ≤ bezel / (1 − 1/√2); keep some bezel visible.
    const radius = options.cornerRadius !== undefined ? outerRadius : Math.min(outerRadius, BEZEL_VISIBLE * side / CORNER_INSET)
    bodyCorners = toolbarFrame ? [radius, radius, 0, 0] : uniform(radius)
  } else {
    // rounded: real display radius on the screenshot pixels (the clip mechanism).
    cornerMode = 'clip'
    let real: Corners
    if (options.screenRadius !== undefined) {
      real = uniform(Math.min(options.screenRadius, displayWidth / 2))
    } else if (toolbarFrame) {
      real = [0, 0, outerRadius, outerRadius]
    } else if (frame === 'laptop') {
      const r = REAL_DISPLAY_RATIO.laptop * shortSide
      real = [r, r, 0, 0]
    } else {
      const phoneClass = frame === 'phone' || ((frame === 'thin' || frame === 'none') && isPhoneAspect(aspect))
      real = uniform((phoneClass ? REAL_DISPLAY_RATIO.phone : REAL_DISPLAY_RATIO.tablet) * shortSide)
    }
    requested = maxOf(real)
    contentCorners = real.map((r) => Math.min(r, cap)) as Corners
    displayCorners = contentCorners
    const r = maxOf(contentCorners)
    let radius: number
    if (explicitBody) radius = outerRadius
    else if (side <= 0) radius = r
    else {
      // Concentric with the real (uncapped) display, but never so round that the display pokes out.
      radius = Math.min(Math.max(outerRadius, requested + side), r + BEZEL_VISIBLE * side / CORNER_INSET)
    }
    bodyCorners = uniform(radius)
  }

  const contentWidth = displayWidth - 2 * inset
  const contentHeight = contentWidth / aspect
  const displayHeight = contentHeight + 2 * inset
  const bodyHeight = displayHeight + top + bottom + toolbar
  const bodyX = (width - bodyWidth) / 2
  const display = { x: bodyX + side, y: top + toolbar, width: displayWidth, height: displayHeight }
  const contentRadius = maxOf(contentCorners)
  const geometry: DeviceGeometry = {
    width,
    height: bodyHeight,
    body: { x: bodyX, y: 0, width: bodyWidth, height: bodyHeight },
    bodyRadius: maxOf(bodyCorners),
    bodyCorners,
    display,
    displayRadius: maxOf(displayCorners),
    displayCorners,
    screen: { x: display.x + inset, y: display.y + inset, width: contentWidth, height: contentHeight },
    contentRadius,
    contentCorners,
    cornerMode,
    screenDisplay: presentation === 'clip' ? 'rounded' : presentation,
    requestedContentRadius: requested,
    capped: requested > contentRadius + 1e-9,
  }
  if (toolbar > 0) geometry.toolbar = { x: bodyX, y: 0, width: bodyWidth, height: toolbar }
  if (frame === 'laptop') {
    const baseHeight = LAPTOP_BASE_HEIGHT_RATIO * width
    geometry.base = { x: 0, y: bodyHeight, width, height: baseHeight }
    geometry.height = bodyHeight + baseHeight
  }
  return geometry
}

/** Width that makes a device of the given frame exactly `height` tall. Device height is linear in width. */
export function deviceWidthForHeight(
  frame: DeviceLayer['frame'],
  height: number,
  screenAspect: number,
  options: Partial<DeviceLayer['frameOptions']> = {},
  policy: CornerPolicy = {},
): number {
  const unit = deviceGeometry(frame, 1000, screenAspect, options, policy).height / 1000
  return height / unit
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

export function sourceAspect(asset: Pick<Asset, 'width' | 'height'>, crop?: ImageLayer['crop']): number {
  const width = asset.width * (crop?.width ?? 1)
  const height = asset.height * (crop?.height ?? 1)
  return height > 0 ? width / height : 1
}

/** Rectangle (relative to the layer box) the image pixels occupy, before rotation. */
export function imageContentRect(box: { width: number; height: number }, aspect: number, fit: ImageLayer['fit']): Rect {
  if (fit === 'fill') return { x: 0, y: 0, width: box.width, height: box.height }
  const boxAspect = box.width / box.height
  const containWide = aspect > boxAspect
  const useWidth = fit === 'contain' ? containWide : !containWide
  const width = useWidth ? box.width : box.height * aspect
  const height = useWidth ? box.width / aspect : box.height
  return { x: (box.width - width) / 2, y: (box.height - height) / 2, width, height }
}

// ---------------------------------------------------------------------------
// Transforms
// ---------------------------------------------------------------------------

/** 2D affine matrix [a, b, c, d, e, f] mapping (x, y) → (a x + c y + e, b x + d y + f). */
export type Matrix = [number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]

export const apply = (m: Matrix, p: Point): Point => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] })

/** Local matrix of a layer: translate to (x, y), then rotate around the box center. */
export function layerMatrix(layer: { x: number; y: number; rotation: number }, size: { width: number; height: number }): Matrix {
  const rad = (layer.rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const cx = size.width / 2
  const cy = size.height / 2
  // translate(x + cx, y + cy) * rotate * translate(-cx, -cy)
  return [cos, sin, -sin, cos, layer.x + cx - cos * cx + sin * cy, layer.y + cy - sin * cx - cos * cy]
}

export const rectCorners = (r: Rect): Point[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.width, y: r.y },
  { x: r.x + r.width, y: r.y + r.height },
  { x: r.x, y: r.y + r.height },
]

export function boundsOf(points: Point[]): Rect {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

export function polygonArea(points: Point[]): number {
  let area = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area) / 2
}

/** Sutherland–Hodgman clipping of `subject` by a convex `clip` polygon. */
export function clipPolygon(subject: Point[], clip: Point[]): Point[] {
  let output = subject
  const orientation = Math.sign(signedArea(clip)) || 1
  for (let i = 0; i < clip.length && output.length > 0; i += 1) {
    const a = clip[i]!
    const b = clip[(i + 1) % clip.length]!
    const inside = (p: Point) => orientation * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) >= -1e-9
    const intersect = (p: Point, q: Point): Point => {
      const a1 = b.y - a.y
      const b1 = a.x - b.x
      const c1 = a1 * a.x + b1 * a.y
      const a2 = q.y - p.y
      const b2 = p.x - q.x
      const c2 = a2 * p.x + b2 * p.y
      const det = a1 * b2 - a2 * b1
      if (Math.abs(det) < 1e-12) return q
      return { x: (b2 * c1 - b1 * c2) / det, y: (a1 * c2 - a2 * c1) / det }
    }
    const input = output
    output = []
    for (let j = 0; j < input.length; j += 1) {
      const current = input[j]!
      const previous = input[(j + input.length - 1) % input.length]!
      if (inside(current)) {
        if (!inside(previous)) output.push(intersect(previous, current))
        output.push(current)
      } else if (inside(previous)) {
        output.push(intersect(previous, current))
      }
    }
  }
  return output
}

function signedArea(points: Point[]): number {
  let area = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    area += a.x * b.y - b.x * a.y
  }
  return area / 2
}

export const intersectionArea = (a: Point[], b: Point[]) => polygonArea(clipPolygon(a, b))

// ---------------------------------------------------------------------------
// Layer sizes and flattening
// ---------------------------------------------------------------------------

export type AssetLookup = (assetId: string) => Asset | undefined

/** Rough text height when no browser measurement exists (used only for pre-render heuristics). */
export function estimateTextHeight(layer: TextLayer): number {
  const style = layer.style
  const padding = (layer.box?.padding ?? 0) * 2
  const innerWidth = Math.max(1, layer.width - padding)
  let lines = 0
  for (const paragraph of layer.text.split('\n')) {
    let width = 0
    for (const char of paragraph) {
      width += /[⺀-鿿가-힯豈-﫿＀-￯]/.test(char) ? style.fontSize : style.fontSize * 0.56
      width += style.letterSpacing
    }
    lines += Math.max(1, Math.ceil(width / innerWidth))
  }
  return lines * style.fontSize * style.lineHeight + padding
}

export function layerSize(layer: Layer, lookup: AssetLookup, measuredHeights?: Map<string, number>): { width: number; height: number } {
  switch (layer.type) {
    case 'image': {
      if (layer.height !== undefined) return { width: layer.width, height: layer.height }
      const asset = lookup(layer.assetId)
      const aspect = asset ? sourceAspect(asset, layer.crop) : 1
      return { width: layer.width, height: layer.width / aspect }
    }
    case 'device': {
      const geometry = deviceGeometryFor(layer, lookup)
      return { width: geometry.width, height: geometry.height }
    }
    case 'text':
      return { width: layer.width, height: layer.height ?? measuredHeights?.get(layer.id) ?? estimateTextHeight(layer) }
    case 'shape':
    case 'path':
    case 'group':
      return { width: layer.width, height: layer.height }
  }
}

export function screenAspectFor(layer: DeviceLayer, lookup: AssetLookup): number {
  const asset = layer.assetId ? lookup(layer.assetId) : undefined
  if (asset && asset.width > 0 && asset.height > 0) return asset.width / asset.height
  return layer.screenAspect ?? 9 / 19.5
}

/** Corner policy for a device: clip radius is capped on protected screenshots without the cornerRadius grant. */
export function cornerPolicyFor(layer: DeviceLayer, lookup: AssetLookup): CornerPolicy {
  const asset = layer.assetId ? lookup(layer.assetId) : undefined
  const capped = Boolean(asset?.protection.enabled) && !asset?.protection.grants.cornerRadius
  return { clipCapRatio: capped ? DEFAULT_CORNER_RATIO : Number.POSITIVE_INFINITY }
}

export function deviceGeometryFor(layer: DeviceLayer, lookup: AssetLookup): DeviceGeometry {
  return deviceGeometry(layer.frame, layer.width, screenAspectFor(layer, lookup), layer.frameOptions, cornerPolicyFor(layer, lookup))
}

export type FlatLayer = {
  layer: Layer
  /** Paint order index across the whole page (0 = bottom). */
  order: number
  depth: number
  parentIds: string[]
  /** Local → canvas transform (excluding perspective). */
  matrix: Matrix
  size: { width: number; height: number }
  /** Corners of the layer box in canvas coordinates. */
  corners: Point[]
  bounds: Rect
  rotation: number
  opacity: number
  visible: boolean
  /** Pixel-altering effects on this layer or any ancestor group (blendMode, blur, mask). */
  effects: LayerEffect[]
}

export type LayerEffect = 'blendMode' | 'blur' | 'mask'

/** Effects a layer itself applies to its own pixels (and to its children for groups). */
export function ownEffects(layer: Layer): LayerEffect[] {
  const out: LayerEffect[] = []
  if (layer.blendMode && layer.blendMode !== 'normal') out.push('blendMode')
  if (layer.blur && layer.blur > 0) out.push('blur')
  if (layer.mask) out.push('mask')
  return out
}

/** Walks the layer tree in paint order and resolves canvas-space transforms. */
export function flattenLayers(page: Page, lookup: AssetLookup, measuredHeights?: Map<string, number>): FlatLayer[] {
  const out: FlatLayer[] = []
  const walk = (layers: Layer[], parent: Matrix, parentIds: string[], rotation: number, opacity: number, visible: boolean, inherited: LayerEffect[]) => {
    for (const layer of layers) {
      const size = layerSize(layer, lookup, measuredHeights)
      const matrix = multiply(parent, layerMatrix(layer, size))
      const corners = rectCorners({ x: 0, y: 0, ...size }).map((point) => apply(matrix, point))
      const flat: FlatLayer = {
        layer,
        order: out.length,
        depth: parentIds.length,
        parentIds,
        matrix,
        size,
        corners,
        bounds: boundsOf(corners),
        rotation: rotation + layer.rotation,
        opacity: opacity * layer.opacity,
        visible: visible && layer.visible,
        effects: [...new Set([...inherited, ...ownEffects(layer)])],
      }
      out.push(flat)
      if (layer.type === 'group') {
        walk(layer.children, matrix, [...parentIds, layer.id], flat.rotation, flat.opacity, flat.visible, flat.effects)
      }
    }
  }
  walk(page.layers, IDENTITY, [], 0, 1, true, [])
  return out
}

/** Canvas-space polygon of the pixels an image/device layer takes from its asset. */
export function protectedContentPolygon(flat: FlatLayer, lookup: AssetLookup): Point[] | null {
  const layer = flat.layer
  if (layer.type === 'image') {
    const asset = lookup(layer.assetId)
    if (!asset) return null
    const content = imageContentRect(flat.size, sourceAspect(asset, layer.crop), layer.fit)
    const clipped = layer.fit === 'cover' ? intersectRect(content, { x: 0, y: 0, ...flat.size }) : content
    return rectCorners(clipped).map((point) => apply(flat.matrix, point))
  }
  if (layer.type === 'device') {
    const geometry = deviceGeometryFor(layer, lookup)
    return rectCorners(geometry.screen).map((point) => apply(flat.matrix, point))
  }
  return null
}

export function intersectRect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const right = Math.min(a.x + a.width, b.x + b.width)
  const bottom = Math.min(a.y + a.height, b.y + b.height)
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) }
}

export const round1 = (value: number) => Math.round(value * 10) / 10
export const roundRect = (rect: Rect): Rect => ({ x: round1(rect.x), y: round1(rect.y), width: round1(rect.width), height: round1(rect.height) })
