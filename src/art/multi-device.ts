import type { Point, Rect } from '../engine/geometry.js'
import type { DeviceLayout, DeviceLayoutId, DeviceLayoutReport, GrantableEffect } from '../engine/schema.js'

type Size = { width: number; height: number }
type Crop = NonNullable<DeviceLayout['detailCrop']>
type Effect = DeviceLayoutReport['effects'][number]
type Item = {
  assetId: string
  /** The outer frame's width/height and the visible screen's shortest edge per unit width. */
  aspect: number
  screenPerWidth: number
  protected: boolean
  grants: GrantableEffect[]
}
type Anchor = Point & { weight: number }
type Placement = {
  assetId: string
  index: number
  rect: Rect
  bounds: Rect
  rotation?: number
  perspective?: { rotateX: number; rotateY: number; distance: number }
  crop?: Crop
}
export type DevicePlan = { placements: Placement[]; report: DeviceLayoutReport; notes: string[] }

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high))
const t = (i: number, n: number) => n > 1 ? i / (n - 1) : 0.5
const a = (x: number, y: number, weight = 1): Anchor => ({ x, y, weight })
const MID = 0.48

function rows(count: number, columns: number, rowWidth: (row: number) => number = () => columns): Anchor[] {
  const groups: number[] = []
  for (let left = count; left > 0;) {
    const size = Math.min(left, rowWidth(groups.length))
    groups.push(size)
    left -= size
  }
  const widest = Math.max(...groups)
  return groups.flatMap((size, row) => Array.from({ length: size }, (_, i) => {
    const span = (size - 1) / Math.max(1, widest - 1)
    return a(0.5 + (t(i, size) - 0.5) * span, t(row, groups.length))
  }))
}

function shapes(id: DeviceLayoutId, count: number, overlap: boolean, inverted: boolean): Anchor[][] {
  const sequence = (fn: (u: number, i: number) => Anchor) => Array.from({ length: count }, (_, i) => fn(t(i, count), i))
  const support = (fn: (u: number, i: number) => Anchor) => Array.from({ length: count - 1 }, (_, i) => fn(t(i, count - 1), i))
  switch (id) {
    case 'linear-array':
      return [sequence((u) => a(u, MID)), sequence((u) => a(0.5, u))]
    case 'center-hero':
      return [[a(0.5, MID, 1.58), ...support((_, i) => a(i % 2, count <= 3 ? MID : t(Math.floor(i / 2), Math.ceil((count - 1) / 2))))]]
    case 'staggered':
      return [sequence((u, i) => a(u, count === 3 ? [0.08, 0.45, 0.45][i]! : Math.min(0.92, 0.12 + Math.ceil(i / 2) * 1.24 / count), i === 0 ? 1.1 : 1))]
    case 'asymmetric':
      return [[a(0, 0.43, 1.65), ...support((u) => a(1, 0.04 + u * 0.92))]]
    case 'floating-depth':
      return [
        [a(0.82, 0.03, 1.25), ...support((u, i) => a(i % 2 ? 0.57 : 0.05, 0.45 + u * 0.54, 0.93 - u * 0.16))],
        sequence((u, i) => a(u, i % 2 ? 0.68 : 0.27, i === 0 ? 1.25 : 0.9)),
      ]
    case 'triangular':
      return [rows(count, count, (row) => row + 1).map((point) => a(point.x, inverted ? 1 - point.y : point.y))]
    case 'freeform':
      return [count === 3 ? [a(0.01, 0.09, 1.18), a(0.78, 0.09, 0.91), a(0.91, 0.91)] :
        sequence((u, i) => a(i % 2 ? 0.92 : 0.1 + 0.22 * u, u, 1.12 - 0.25 * (i % 3) / 2))]
    case 'diagonal-flow':
      return [sequence((u) => a(u, u)), sequence((u) => a(0.1 + u * 0.8, u))]
    case 'fan-spread':
      return [sequence((u) => a(u, 0.25 + 0.43 * (2 * u - 1) ** 2, 1.12 - 0.16 * Math.abs(2 * u - 1)))]
    case 'layered-stack':
      return [overlap
        ? sequence((u, i) => a(0.12 + 0.76 * u, 0.11 + 0.64 * u, i === 0 ? 1.25 : 0.92))
        : sequence((u, i) => a(u, 0.14 + 0.53 * u ** 1.45, i === 0 ? 1.38 : 0.98 - u * 0.16))]
    case 'isometric':
      return [sequence((u, i) => a(u, 0.25 + (i % 2 ? 0.35 : 0.08) + 0.20 * u, i === 0 ? 1.2 : 1))]
    case 'feature-closeup':
      return [[a(0.16, 0.03, 1.75), ...support((u) => a(0.46 + 0.54 * u, 0.96))], [a(0, 0.25, 1.65), ...support((u) => a(1, 0.15 + u * 0.8))]]
  }
}

const bottom = (r: Rect) => r.y + r.height
const right = (r: Rect) => r.x + r.width
const overlapArea = (first: Rect, second: Rect, clearance = 0) => (
  Math.max(0, Math.min(right(first), right(second)) - Math.max(first.x, second.x) + clearance)
  * Math.max(0, Math.min(bottom(first), bottom(second)) - Math.max(first.y, second.y) + clearance)
)
const may = (item: Item, effect: Effect) => !item.protected || item.grants.includes(effect)

function occupiedBox(size: Size, rotation: number, perspective: boolean): Size {
  // The renderer uses shallow perspective at distance >=4 times the longer edge. Margin covers
  // the expanded projected silhouette. Rotation can use the precise rectangular envelope.
  if (perspective) return { width: size.width * 1.17, height: size.height * 1.17 }
  const phi = Math.abs(rotation) * Math.PI / 180
  return { width: size.width * Math.cos(phi) + size.height * Math.sin(phi), height: size.height * Math.cos(phi) + size.width * Math.sin(phi) }
}

type Search = {
  region: Rect
  items: Item[]
  anchors: Anchor[]
  gap: number
  align: boolean
  overlap: boolean
  fan: boolean
  perspective: boolean
  crop?: Crop
}
function fit(search: Search) {
  const { region, items, anchors, gap, align, overlap, fan, perspective, crop } = search
  const rotations = items.map((_, i) => fan ? Math.round((t(i, items.length) - 0.5) * 30) : 0)
  function position(unit: number): Placement[] | undefined {
    const sizes = items.map((item, i) => {
      const scaled = unit * anchors[i]!.weight
      return { width: scaled * Math.sqrt(item.aspect), height: scaled / Math.sqrt(item.aspect) }
    })
    const boxes = sizes.map((size, i) => occupiedBox(size, rotations[i]!, perspective))
    // A small buffer accounts for renderer pixel alignment. Align arrays on a common interval so
    // their centers are evenly spaced even when the assets have different aspect ratios.
    const maxWidth = Math.max(...boxes.map((box) => box.width))
    const maxHeight = Math.max(...boxes.map((box) => box.height))
    if (maxWidth + 4 > region.width || maxHeight + 4 > region.height) return
    const placements = sizes.map((size, i): Placement => {
      const box = boxes[i]!
      const anchor = anchors[i]!
      const width = align ? maxWidth : box.width
      const height = align ? maxHeight : box.height
      const cx = region.x + 2 + width / 2 + (region.width - width - 4) * anchor.x
      const cy = region.y + 2 + height / 2 + (region.height - height - 4) * anchor.y
      return {
        index: i, assetId: items[i]!.assetId,
        rect: { x: cx - size.width / 2, y: cy - size.height / 2, ...size },
        bounds: { x: cx - box.width / 2, y: cy - box.height / 2, ...box },
        ...(rotations[i] ? { rotation: rotations[i] } : {}),
        ...(perspective ? { perspective: { rotateX: 11, rotateY: i % 2 ? -22 : 19, distance: Math.max(200, Math.max(size.width, size.height) * 4) } } : {}),
        ...(crop && i === items.length - 1 ? { crop } : {}),
      }
    })
    if (overlap) {
      // Even with permission, every screen should still read as a screen. Paint the first (main)
      // screen last and cap the cumulative overlap of later-painted frames.
      for (let i = 1; i < placements.length; i += 1) {
        const box = placements[i]!.bounds
        const covered = placements.slice(0, i).reduce((sum, placed) => sum + overlapArea(box, placed.bounds), 0)
        if (covered > box.width * box.height * clamp(0.56 - gap / 1600, 0.2, 0.56)) return
      }
    } else if (placements.some((current, i) => placements.slice(0, i).some((previous) => overlapArea(current.bounds, previous.bounds, Math.max(3, gap)) > 0))) {
      return
    }
    return placements
  }
  let low = 0
  let high = Math.max(region.width, region.height) * 2
  let best: Placement[] = []
  for (let i = 0; i < 19; i += 1) {
    const unit = (low + high) / 2
    const placed = position(unit)
    if (placed) { best = placed; low = unit } else high = unit
  }
  const minSide = best.length ? Math.min(...best.filter((p) => !p.crop).map((p) => p.rect.width * items[p.index]!.screenPerWidth)) : 0
  return { placements: best, minSide }
}

export function planDevices(input: { area: Rect; shortEdge: number; items: Item[]; layout: DeviceLayout; detailAspect?: number }): DevicePlan {
  const { area, shortEdge, layout } = input
  const notes: string[] = []
  const index = input.items.findIndex((item) => item.assetId === layout.primaryAssetId)
  if (index === -1 && layout.primaryAssetId) notes.push('The chosen primary screen is not on this page. The first screen is used.')
  const primary = input.items[Math.max(0, index)]!
  const items = [primary, ...input.items.filter((_, i) => i !== Math.max(0, index))]
  const portion = layout.region
  const region = portion ? { x: area.x + portion.x * area.width, y: area.y + portion.y * area.height, width: portion.width * area.width, height: portion.height * area.height } : area
  const preferredGap = layout.gap ?? shortEdge * 0.027
  const target = layout.minSide ?? shortEdge * 0.13
  let gap = Math.min(preferredGap, Math.min(region.width, region.height) * 0.22)
  const requestedEffect: Partial<Record<DeviceLayoutId, Effect>> = { 'fan-spread': 'rotation', 'layered-stack': 'occlusion', isometric: 'perspective', 'feature-closeup': 'crop' }
  const effect = requestedEffect[layout.id]
  const affected = effect === 'crop' ? [primary] : effect === 'occlusion' ? items.slice(1)
    : effect === 'rotation' ? items.filter((_, i) => Math.abs(t(i, items.length) - 0.5) > 0.01) : items
  const eligible = effect ? affected.every((item) => may(item, effect)) : false
  const missingPermissions = effect && !eligible ? [effect] : []
  const crop = effect === 'crop' && eligible ? layout.detailCrop ?? { x: 0.08, y: 0.20, width: 0.84, height: 0.30 } : undefined
  const has = (key: Effect) => eligible && effect === key && (items.length > 1 || key === 'perspective')
  let effective: DeviceLayoutReport['effective'] = items.length === 1 && !crop && !has('perspective') ? 'single' : layout.id
  const detailAspect = input.detailAspect ?? primary.aspect
  const detailRatio = crop ? detailAspect * crop.width / crop.height : 1
  const details = crop ? [...items, { ...primary, aspect: detailRatio, screenPerWidth: Math.min(1, 1 / detailRatio) }] : items
  const params = { region, gap, overlap: has('occlusion'), fan: has('rotation'), perspective: has('perspective'), align: layout.id === 'linear-array' }
  const layouts = effective === 'single' ? [[a(0.5, MID)]]
    : shapes(layout.id, items.length, params.overlap, layout.inverted ?? false)
  const placement = layouts.map((list) => {
    const anchors = list.map((anchor, i) => {
      const custom = layout.id === 'freeform' ? layout.anchors?.find((value) => value.assetId === items[i]!.assetId) : undefined
      // The first anchor is the declared primary. Weight is usable as a direct override.
      return a(custom?.x ?? anchor.x, custom?.y ?? anchor.y, custom?.weight ?? (i === 0 ? layout.heroWeight : undefined) ?? anchor.weight)
    })
    if (crop) anchors.push(a(0.96, 0.26, 1.05))
    return fit({ ...params, items: details, anchors, ...(crop ? { crop } : {}) })
  })
  let best = placement.reduce((first, second) => second.minSide > first.minSide ? second : first)
  // Retain the intended topology at small sizes when viable. A compact gallery is a last resort
  // for constrained canvases, heavy sets or coincident custom anchors.
  if (best.minSide < target && items.length > 1 && (!layout.anchors?.length || best.placements.length === 0)) {
    const cols = clamp(Math.round(Math.sqrt(items.length * region.width / region.height)), 1, items.length)
    const options = [...new Set([1, 2, cols - 1, cols, cols + 1, items.length].filter((n) => n > 0 && n <= items.length))]
    const gallery = options.map((n) => fit({
      region, items, gap: Math.min(gap, shortEdge * 0.017), overlap: false, fan: false, perspective: false, align: true, anchors: rows(items.length, n),
    })).reduce((first, second) => second.minSide > first.minSide ? second : first)
    if (gallery.minSide > best.minSide * 1.36) {
      best = gallery
      effective = 'compact-gallery'
      gap = Math.min(gap, shortEdge * 0.017)
      notes.push('The available space and screen proportions favor a compact gallery to keep the screenshots readable.')
    }
  }
  if (!best.placements.length) {
    // The requested region/gap can itself be impossible. Retry in the full safe area with a
    // reduced gap and preserve all originals. This does not grant any effect.
    const columns = Math.max(1, Math.ceil(Math.sqrt(items.length * area.width / area.height)))
    best = fit({ region: area, items, gap: 3, align: true, overlap: false, fan: false, perspective: false, anchors: rows(items.length, columns) })
    effective = 'compact-gallery'
    gap = 3
    notes.push('The selected product region, anchors or spacing could not fit. The full safe area and a reduced gap are used.')
  }
  if (gap < preferredGap) notes.push('The requested gap was reduced to fit the available region.')
  if (best.minSide < target) notes.push('The smallest screenshot is below the requested readable size. A larger product area or fewer screens would help.')
  const placements = best.placements
  const effects: Effect[] = []
  if (placements.some((value) => value.rotation)) effects.push('rotation')
  if (placements.some((value) => value.perspective)) effects.push('perspective')
  if (params.overlap && placements.some((value, i) => placements.slice(0, i).some((other) => overlapArea(value.bounds, other.bounds) > 0))) effects.push('occlusion')
  if (placements.some((value) => value.crop)) effects.push('crop')
  if (crop && !effects.includes('crop')) notes.push('The feature inset was omitted to leave room for every full screenshot.')
  return {
    placements: effects.includes('occlusion') ? [...placements].reverse() : placements,
    report: {
      requested: layout.id, effective, primaryAssetId: primary.assetId, screenCount: items.length,
      minScreenSide: Math.round(best.minSide), targetMinSide: Math.max(1, Math.round(target)), gap: Math.round(gap),
      effects, missingPermissions, detailInset: effects.includes('crop'),
    },
    notes,
  }
}
