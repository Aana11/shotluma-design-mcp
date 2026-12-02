/**
 * Candidate rounds: several art-direction combinations for the same page (same canvas, same
 * screenshots, same copy) so the user compares expression, not content.
 */
import { flattenLayers, type Rect } from '../engine/geometry.js'
import {
  ArtCombo, ART_DIRECTION_IDS, type ArtDirectionId, type Asset, type CompositionId, type DeviceLayout, type Page, type PresentationId, type Project, type VisualStyleId,
} from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { ART_DIRECTIONS, STYLE_AFFINITY } from './catalog.js'
import type { ComposeResult, ComposeText } from './composer.js'

export type ComboInput = {
  artDirection: ArtDirectionId
  composition?: CompositionId
  presentation?: PresentationId
  secondaryArtDirection?: ArtDirectionId
  visualStyles?: VisualStyleId[]
  deviceLayout?: DeviceLayout
}

export function completeCombo(input: ComboInput, fallbackStyles: VisualStyleId[], screenshots: number): ArtCombo {
  const spec = ART_DIRECTIONS[input.artDirection]
  if (!spec) throw new DesignError('INVALID_INPUT', `Unknown art direction ${input.artDirection}.`)
  let presentation = input.presentation ?? spec.defaultPresentation
  if (!input.presentation && presentation === 'card-stack' && screenshots < 2) presentation = 'frameless-card'
  const parsed = ArtCombo.safeParse({
    visualStyles: input.visualStyles ?? fallbackStyles,
    composition: input.composition ?? spec.defaultComposition,
    artDirection: input.artDirection,
    presentation,
    ...(input.deviceLayout ? { deviceLayout: input.deviceLayout } : {}),
    ...(input.secondaryArtDirection ? { secondaryArtDirection: input.secondaryArtDirection } : {}),
  })
  if (!parsed.success) throw new DesignError('INVALID_INPUT', `Invalid art combination: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
  return parsed.data
}

/** Picks `count` contrasting combinations: distinct art directions and distinct compositions. */
export function autoCombos(count: number, styles: VisualStyleId[], screenshots: number, exclude: ArtDirectionId[] = [], explore = false): ArtCombo[] {
  const contrasting: ArtDirectionId[] = explore ? ['cinematic-hero', 'typography-driven', 'organic-art', 'neo-brutalism'] : []
  const preferred = [...new Set([...styles.flatMap((style) => STYLE_AFFINITY[style]), ...contrasting, ...ART_DIRECTION_IDS])].filter((id) => !exclude.includes(id))
  const out: ArtCombo[] = []
  const usedCompositions = new Set<string>()
  for (const id of preferred) {
    if (out.length >= count) break
    if (id === 'continuous-story') continue // a series direction: offered through compose_series
    const style = ART_DIRECTIONS[id].pairsWith[0]
    const combo = completeCombo({ artDirection: id }, explore && styles.length === 0 && style ? [style] : styles, screenshots)
    if (usedCompositions.has(combo.composition)) continue
    usedCompositions.add(combo.composition)
    out.push(combo)
  }
  return out
}

/** Candidates in one round must differ in expression; same art direction twice is not a new concept. */
export function assertDistinct(combos: ArtCombo[]): string[] {
  const notes: string[] = []
  const directions = combos.map((combo) => combo.artDirection)
  const dup = directions.find((id, i) => directions.indexOf(id) !== i)
  if (dup) throw new DesignError('CANDIDATES_NOT_DISTINCT', `Two candidates use the art direction "${dup}". A candidate must differ in composition and expression, not only in color or font; choose another art direction.`)
  const compositions = combos.map((combo) => combo.composition)
  if (new Set(compositions).size < compositions.length) notes.push('Some candidates share a composition; they still differ in art direction. Prefer distinct compositions for a clearer choice.')
  return notes
}

function clusters(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b)
  const result: number[] = []
  let start = -Infinity
  for (const value of sorted) {
    if (value - start > 0.13) { result.push(1); start = value }
    else result[result.length - 1]! += 1
  }
  return result
}

/** Device-only geometry. A change of scale, location or paint order preserves the signature. */
export function deviceStructure(rects: Rect[]) {
  const points = rects.map((box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2, size: Math.sqrt(box.width * box.height) }))
  if (!points.length) return { topology: 'no-screens', centers: [], sizes: [], rows: [], columns: [], overlappingPairs: 0 }
  const xs = points.map((item) => item.x)
  const ys = points.map((item) => item.y)
  const avg = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length
  const meanX = avg(xs)
  const meanY = avg(ys)
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 0.001)
  const averageSize = avg(points.map((point) => point.size))
  const centers = points.map((point) => ({ x: (point.x - meanX) / span, y: (point.y - meanY) / span, weight: point.size / averageSize }))
  const sizes = centers.map((point) => point.weight).sort((a, b) => b - a)
  const rows = clusters(centers.map((point) => point.y))
  const columns = clusters(centers.map((point) => point.x))
  const main = centers.find((point) => point.weight === sizes[0])!
  const hierarchy = (sizes[0] ?? 1) > (sizes[1] ?? 1) * 1.25
  const overlappingPairs = rects.reduce((total, box, i) => total + rects.slice(0, i).filter((other) => {
    const width = Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x)
    const height = Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y)
    return width > 0 && height > 0 && width * height > Math.min(box.width * box.height, other.width * other.height) * 0.03
  }).length, 0)
  let topology = 'freeform'
  if (points.length === 1) topology = 'single'
  else if (overlappingPairs > 0) topology = 'overlapping-stack'
  else if (rows.length === 1) topology = hierarchy ? Math.abs(main.x) < 0.2 ? 'center-hero' : 'side-hero-row' : 'horizontal-array'
  else if (columns.length === 1) topology = hierarchy ? 'weighted-column' : 'vertical-array'
  else if (rows.length === 2 && points.length >= 3) {
    topology = 'rows-' + rows.join('+')
    if (points.length === 3) {
      const vertical = [...centers].sort((a, b) => a.y - b.y)
      const single = rows[0] === 1 ? vertical[0]! : vertical[2]!
      const pair = rows[0] === 1 ? vertical.slice(1) : vertical.slice(0, 2)
      const offset = single.x < Math.min(...pair.map((point) => point.x)) - 0.07 || single.x > Math.max(...pair.map((point) => point.x)) + 0.07
      if (offset) topology = rows[0] === 1 ? 'staggered' : 'offset-2+1'
    }
  }
  else if (columns.length === 2 && points.length >= 3) topology = (hierarchy ? 'asymmetric-' : 'columns-') + columns.join('+')
  else {
    const ordered = [...centers].sort((a, b) => a.x - b.x)
    const first = ordered[0]!
    const last = ordered.at(-1)!
    const dx = last.x - first.x
    const dy = last.y - first.y
    if (Math.abs(dy) >= 0.20 && dx >= 0.20) {
      const distance = Math.max(...ordered.map((point) => Math.abs((point.y - first.y) * dx - (point.x - first.x) * dy) / Math.hypot(dx, dy)))
      if (distance < 0.095) topology = dy > 0 ? 'descending-diagonal' : 'ascending-diagonal'
      else if (ordered.every((point, i) => i === 0 || (point.y - ordered[i - 1]!.y) * Math.sign(dy) >= -0.03)) topology = 'staggered'
    }
  }
  return { topology, centers, sizes, rows, columns, overlappingPairs }
}

export function compareDeviceStructures(left: ReturnType<typeof deviceStructure>, right: ReturnType<typeof deviceStructure>) {
  if (!left.centers.length || !right.centers.length) return { distinct: false, centerDistance: 0, sizeDifference: 0 }
  const setDistance = (a: typeof left.centers, b: typeof right.centers) =>
    a.reduce((sum, point) => sum + Math.min(...b.map((other) => Math.hypot(point.x - other.x, point.y - other.y))), 0) / a.length
  const centerDistance = Math.max(setDistance(left.centers, right.centers), setDistance(right.centers, left.centers))
  const sizeDifference = Math.max(...left.sizes.map((value, i) => Math.abs(value - (right.sizes[i] ?? 0))))
  const distinct = centerDistance >= 0.12 || sizeDifference >= 0.23 || left.overlappingPairs !== right.overlappingPairs
    || left.topology !== right.topology && centerDistance >= 0.062
  return { distinct, centerDistance: Math.round(centerDistance * 1000) / 1000, sizeDifference: Math.round(sizeDifference * 1000) / 1000 }
}

export function describeComposition(result: ComposeResult, combo: ArtCombo, width: number, height: number) {
  const ratio = (n: number, size: number) => Math.round(n / size * 100)
  const headline = result.layers.find((layer) => layer.name === 'headline')
  const style = headline?.style as Record<string, unknown> | undefined
  return {
    artDirection: combo.artDirection,
    screenshotBoxesPercent: result.productRects.map((rect) => [ratio(rect.x, width), ratio(rect.y, height), ratio(rect.width, width), ratio(rect.height, height)]),
    deviceStructure: deviceStructure(result.devicePlan?.placements.filter((item) => !item.crop).map((item) => item.rect) ?? result.productRects),
    titlePercent: headline ? [ratio(Number(headline.x), width), ratio(Number(headline.y), height), ratio(Number(headline.width), width)] : [],
    typography: style && { align: style.align, family: style.fontFamily, weight: style.fontWeight, size: style.fontSize, case: style.textTransform ?? 'original' },
    background: result.background,
    decoration: [...new Set(result.layers.filter((layer) => layer.type === 'shape' || layer.type === 'path').map((layer) => layer.name))],
    screenshotTreatment: result.layers.filter((layer) => layer.type === 'device' || layer.type === 'image').map((layer) => layer.frame ?? 'card'),
  }
}

export function compareCompositions(options: { pageId: string; design: ReturnType<typeof describeComposition> }[]) {
  return options.flatMap((left, i) => options.slice(i + 1).map((right) => {
    const { design: a } = left
    const { design: b } = right
    const positions = (d: typeof a) => [...d.titlePercent, ...d.screenshotBoxesPercent.flat()]
    const geometry = Math.max(0, ...positions(a).map((n, index) => Math.abs(n - (positions(b)[index] ?? 0))))
    const multiDevice = a.deviceStructure.centers.length > 1 && b.deviceStructure.centers.length > 1
    const devices = compareDeviceStructures(a.deviceStructure, b.deviceStructure)
    const differentArrangement = multiDevice ? devices.distinct : geometry >= 4
    const changed = (x: unknown, y: unknown) => JSON.stringify(x) !== JSON.stringify(y)
    const dimensions = [
      ...(differentArrangement ? ['composition'] : []),
      ...(a.artDirection !== b.artDirection && changed(a.decoration, b.decoration) ? ['art_direction_and_space'] : []),
      ...(changed(a.typography, b.typography) ? ['typography'] : []),
      ...(changed(a.background, b.background) ? ['background_and_light'] : []),
      ...(changed(a.screenshotTreatment, b.screenshotTreatment) ? ['screenshot_presentation'] : []),
    ]
    return {
      pages: [left.pageId, right.pageId], dimensions, largestLayoutDifferencePercent: geometry,
      deviceArrangement: { topology: [a.deviceStructure.topology, b.deviceStructure.topology], ...devices },
      distinct: differentArrangement && dimensions.length >= 3,
    }
  }))
}

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/** Copy already on a page: named headline/subheadline/eyebrow layers, else the largest texts. */
export function textFromPage(page: Page | undefined): ComposeText {
  if (!page) return {}
  const texts = flattenLayers(page, () => undefined).map((flat) => flat.layer).filter((layer) => layer.type === 'text')
  const byName = (name: string) => texts.find((layer) => layer.type === 'text' && (layer.name ?? '').toLowerCase() === name)
  const sorted = [...texts].sort((a, b) => (b.type === 'text' && a.type === 'text' ? b.style.fontSize - a.style.fontSize : 0))
  const pick = (layer: (typeof texts)[number] | undefined) => (layer && layer.type === 'text' ? layer.text : undefined)
  const headline = pick(byName('headline')) ?? pick(sorted[0])
  const subheadline = pick(byName('subheadline')) ?? (sorted[1] && pick(sorted[1]) !== headline ? pick(sorted[1]) : undefined)
  const eyebrow = pick(byName('eyebrow'))
  return { ...(headline ? { headline } : {}), ...(subheadline ? { subheadline } : {}), ...(eyebrow ? { eyebrow } : {}) }
}

/** Screenshot assets shown on a page, in paint order; else every screenshot in the project. */
export function screenshotsFor(project: Project, page: Page | undefined, assetIds?: string[]): Asset[] {
  const lookup = new Map(project.assets.map((asset) => [asset.id, asset]))
  if (assetIds && assetIds.length > 0) {
    return assetIds.map((id) => {
      const asset = lookup.get(id)
      if (!asset) throw new DesignError('ASSET_NOT_FOUND', `Asset ${id} is not in the project.`)
      if (asset.purpose === 'font') throw new DesignError('INVALID_INPUT', `Asset ${id} is a font.`)
      return asset
    })
  }
  if (page) {
    const ids = flattenLayers(page, (id) => lookup.get(id))
      .map((flat) => (flat.layer.type === 'device' || flat.layer.type === 'image' ? flat.layer.assetId : undefined))
      .filter((id): id is string => Boolean(id && lookup.get(id)?.purpose === 'screenshot'))
    if (ids.length > 0) return [...new Set(ids)].map((id) => lookup.get(id)!)
  }
  const all = project.assets.filter((asset) => asset.purpose === 'screenshot' && !asset.replacedBy)
  if (all.length === 0) throw new DesignError('INVALID_INPUT', 'No screenshot assets: import screenshots first (import_assets purpose "screenshot").')
  return all
}

export const seedOf = (text: string) => {
  let h = 2166136261
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}
