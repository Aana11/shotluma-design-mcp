/**
 * Pure geometry shared by the operations, layout engine, validator and renderer.
 * Keeping device/image math here (and only here) guarantees that what the
 * validator checks is exactly what the renderer draws.
 */
import type { Asset, DeviceLayer, ImageLayer, Layer, Page, TextLayer } from './schema.js'

export type Rect = { x: number; y: number; width: number; height: number }
export type Point = { x: number; y: number }

// ---------------------------------------------------------------------------
// Device frames (program drawn, no bitmap overlays)
// ---------------------------------------------------------------------------

export type DeviceGeometry = {
  width: number
  height: number
  /** Body (the part with the bezel) relative to the layer origin. */
  body: Rect
  bodyRadius: number
  /** Rounded display area (filled with screenColor) relative to the layer origin. */
  display: Rect
  displayRadius: number
  /** Screenshot rectangle relative to the layer origin. Its aspect equals the screenshot aspect. */
  screen: Rect
  /** Corner radius applied to the screenshot pixels themselves (0 in inset mode: nothing is cut). */
  contentRadius: number
  cornerMode: 'inset' | 'clip'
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

export type CornerPolicy = {
  /** Overrides frameOptions.screenCorners. */
  mode?: 'inset' | 'clip'
  /** Max clip radius as a fraction of the screenshot's shorter side (Infinity = unlimited). */
  clipCapRatio?: number
}

/**
 * Program-drawn frame geometry with concentric corners (body radius = display
 * radius + bezel). Inset mode (default) draws a realistically rounded display
 * and places the screenshot just inside it, so the screenshot's square corners
 * fall within the rounded display and no pixel is cut. Clip mode rounds the
 * screenshot itself, capped by the protection policy.
 */
export function deviceGeometry(
  frame: DeviceLayer['frame'],
  width: number,
  screenAspect: number,
  options: Partial<DeviceLayer['frameOptions']> = {},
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
  const requested = Math.max(0, Math.min(options.screenRadius ?? (toolbarFrame ? 0 : outerRadius - side), displayWidth / 2))
  const mode = policy.mode ?? (options.screenCorners === 'clip' ? 'clip' : 'inset')

  let inset = 0
  let displayRadius = requested
  let contentRadius = 0
  let contentWidth = displayWidth
  if (mode === 'inset') {
    inset = requested * CORNER_INSET
    contentWidth = displayWidth - 2 * inset
  } else {
    const cap = (policy.clipCapRatio ?? Number.POSITIVE_INFINITY) * Math.min(displayWidth, displayWidth / aspect)
    displayRadius = Math.min(requested, cap)
    contentRadius = displayRadius
  }
  const contentHeight = contentWidth / aspect
  const displayHeight = contentHeight + 2 * inset
  const bodyHeight = displayHeight + top + bottom + toolbar
  const bodyX = (width - bodyWidth) / 2
  const bodyRadius = options.cornerRadius !== undefined || toolbarFrame
    ? outerRadius
    : side > 0 ? displayRadius + side : displayRadius
  const display = { x: bodyX + side, y: top + toolbar, width: displayWidth, height: displayHeight }
  const geometry: DeviceGeometry = {
    width,
    height: bodyHeight,
    body: { x: bodyX, y: 0, width: bodyWidth, height: bodyHeight },
    bodyRadius,
    display,
    displayRadius,
    screen: { x: display.x + inset, y: display.y + inset, width: contentWidth, height: contentHeight },
    contentRadius,
    cornerMode: mode,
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
}

/** Walks the layer tree in paint order and resolves canvas-space transforms. */
export function flattenLayers(page: Page, lookup: AssetLookup, measuredHeights?: Map<string, number>): FlatLayer[] {
  const out: FlatLayer[] = []
  const walk = (layers: Layer[], parent: Matrix, parentIds: string[], rotation: number, opacity: number, visible: boolean) => {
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
      }
      out.push(flat)
      if (layer.type === 'group') {
        walk(layer.children, matrix, [...parentIds, layer.id], flat.rotation, flat.opacity, flat.visible)
      }
    }
  }
  walk(page.layers, IDENTITY, [], 0, 1, true)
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
