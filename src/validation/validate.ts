/**
 * Design validation. Issues are split into:
 *  - error:      blocks export (broken data, missing/modified assets, protected content violated)
 *  - warning:    probably a defect, export still allowed (clipped text, overflow, missing font)
 *  - suggestion: design advice (empty zones, contrast, small screenshots)
 *  - info:       facts worth knowing (font fallback for some glyphs, intentional bleed)
 * Decoration that deliberately bleeds off the canvas is never an error.
 */
import fs from 'node:fs/promises'
import { sha256 } from '../assets/inspect.js'
import {
  clipPolygon, deviceGeometryFor, flattenLayers, intersectionArea, polygonArea, protectedContentPolygon, rectCorners,
  type FlatLayer, type Rect,
} from '../engine/geometry.js'
import { assetLookup } from '../engine/operations.js'
import { checkLayerPolicy, hasGrant, isProtected, layerAssetId } from '../engine/protection.js'
import type { Page, Project } from '../engine/schema.js'
import type { FontReport, LayerMeasure, RenderOutput } from '../renderer/renderer.js'
import { resolveInsideProject } from '../security/paths.js'
import type { FidelityReport } from './fidelity.js'

export type Severity = 'error' | 'warning' | 'suggestion' | 'info'

export type Issue = {
  severity: Severity
  code: string
  message: string
  pageId?: string
  layerId?: string
  assetId?: string
}

export type AssetIntegrity = { assetId: string; file: string; exists: boolean; sha256Match: boolean }

export async function checkAssetFiles(projectDir: string, project: Project, onlyIds?: Set<string>): Promise<AssetIntegrity[]> {
  const out: AssetIntegrity[] = []
  for (const asset of project.assets) {
    if (onlyIds && !onlyIds.has(asset.id)) continue
    try {
      const bytes = await fs.readFile(resolveInsideProject(projectDir, asset.file))
      out.push({ assetId: asset.id, file: asset.file, exists: true, sha256Match: sha256(bytes) === asset.sha256 })
    } catch {
      out.push({ assetId: asset.id, file: asset.file, exists: false, sha256Match: false })
    }
  }
  return out
}

export function referencedAssetIds(project: Project, pages: Page[]): Set<string> {
  const ids = new Set<string>()
  const lookup = assetLookup(project)
  for (const page of pages) {
    if (page.background.type === 'image') ids.add(page.background.assetId)
    for (const flat of flattenLayers(page, lookup)) {
      const id = layerAssetId(flat.layer)
      if (id) ids.add(id)
    }
  }
  for (const asset of project.assets) if (asset.purpose === 'font' && !asset.replacedBy) ids.add(asset.id)
  return ids
}

const area = (rect: Rect) => Math.max(0, rect.width) * Math.max(0, rect.height)
const overlapRect = (a: Rect, b: Rect) => {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  return area({ x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y })
}

function luminance(hex: string): number | null {
  const match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex) ?? /^#([0-9a-f]{3})$/i.exec(hex)
  if (!match) return null
  const value = match[1]!.length === 3 ? match[1]!.split('').map((c) => c + c).join('') : match[1]!
  const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

export type PageEvidence = {
  render?: RenderOutput
  fidelity?: FidelityReport[]
}

/** Measured bounds override geometric estimates when a render pass exists. */
function boundsFor(flat: FlatLayer, measures: Map<string, LayerMeasure>): Rect {
  return measures.get(flat.layer.id)?.bounds ?? flat.bounds
}

export function validatePage(project: Project, page: Page, evidence: PageEvidence = {}): Issue[] {
  const issues: Issue[] = []
  const lookup = assetLookup(project)
  const measures = new Map((evidence.render?.layers ?? []).map((measure) => [measure.layerId, measure]))
  const measuredHeights = new Map([...measures.values()].filter((m) => m.text).map((m) => [m.layerId, m.height]))
  const flats = flattenLayers(page, lookup, measuredHeights)
  const canvas: Rect = { x: 0, y: 0, width: page.width, height: page.height }
  const canvasPoly = rectCorners(canvas)
  const push = (issue: Omit<Issue, 'pageId'>) => issues.push({ pageId: page.id, ...issue })
  const fidelity = new Map((evidence.fidelity ?? []).map((report) => [report.layerId, report]))
  const visible = flats.filter((flat) => flat.visible && flat.opacity > 0.001 && flat.layer.type !== 'group')

  // --- Protected content ---------------------------------------------------
  for (const flat of flats) {
    for (const violation of checkLayerPolicy(flat, lookup)) {
      push({ severity: 'error', code: violation.code, message: violation.message, layerId: violation.layerId, assetId: violation.assetId })
    }
    const assetId = layerAssetId(flat.layer)
    const asset = assetId ? lookup(assetId) : undefined
    if (flat.layer.type === 'device' && !flat.layer.assetId) {
      push({ severity: 'warning', code: 'EMPTY_DEVICE', message: `Device ${flat.layer.id} has no screenshot; it renders a placeholder screen.`, layerId: flat.layer.id })
    }
    if (!isProtected(asset) || !flat.visible) continue
    const polygon = protectedContentPolygon(flat, lookup)
    if (!polygon) continue
    const total = polygonArea(polygon)
    const inside = polygonArea(clipPolygon(polygon, canvasPoly))
    if (total > 0 && inside / total < 0.9999 && !hasGrant(asset, 'crop')) {
      push({
        severity: 'error',
        code: 'PROTECTED_CROPPED_BY_CANVAS',
        message: `${asset.purpose} ${asset.id} in layer ${flat.layer.id} is cut by the canvas edge (${((1 - inside / total) * 100).toFixed(2)}% hidden). Move/scale it fully inside, or record the user's crop authorization.`,
        layerId: flat.layer.id,
        assetId: asset.id,
      })
    }
    const report = fidelity.get(flat.layer.id)
    const occluders = visible.filter((other) => other.order > flat.order && !other.parentIds.includes(flat.layer.id) && intersectionArea(other.corners, polygon) > 0.5)
    if (occluders.length > 0 && !hasGrant(asset, 'occlusion')) {
      const pixelProof = report?.occlusion
      if (pixelProof && pixelProof.pass) {
        push({ severity: 'info', code: 'PROTECTED_BOX_OVERLAP', message: `Boxes of ${occluders.map((o) => o.layer.id).join(', ')} overlap ${asset.id} in layer ${flat.layer.id}, but the pixel check found no covered pixels (transparent areas).`, layerId: flat.layer.id, assetId: asset.id })
      } else {
        push({
          severity: 'error',
          code: 'PROTECTED_OCCLUDED',
          message: `Layer(s) ${occluders.map((o) => o.layer.id).join(', ')} are painted over ${asset.purpose} ${asset.id} (layer ${flat.layer.id}). Move them off the protected area or below it, or record the user's occlusion authorization.`,
          layerId: flat.layer.id,
          assetId: asset.id,
        })
      }
    }
    // Pixel evidence that no box-level check explains (e.g. a shadow cast onto the asset).
    if (report && report.occlusion.mismatchedPixels > 0 && occluders.length === 0 && !hasGrant(asset, 'occlusion')) {
      // Shadows and blur paint beyond a layer's box; grow each later layer by that reach.
      const reachOf = (layer: FlatLayer['layer']) => {
        const shadows = [...(layer.shadow ? [layer.shadow] : []), ...(layer.shadows ?? [])]
        const blur = (layer.blur ?? 0) * 2.5
        return { dx: Math.max(0, ...shadows.map((s) => Math.abs(s.x) + s.blur + Math.abs(s.spread))) + blur, dy: Math.max(0, ...shadows.map((s) => Math.abs(s.y) + s.blur + Math.abs(s.spread))) + blur }
      }
      const suspects = visible
        .filter((other) => other.order > flat.order && !other.parentIds.includes(flat.layer.id))
        .filter((other) => {
          const { dx, dy } = reachOf(other.layer)
          if (dx === 0 && dy === 0) return false
          const b = other.bounds
          return intersectionArea(rectCorners({ x: b.x - dx, y: b.y - dy, width: b.width + 2 * dx, height: b.height + 2 * dy }), polygon) > 0
        })
        .map((other) => other.layer.id)
      const blendBelow = visible
        .filter((other) => other.order < flat.order && other.layer.type === 'shape' && other.layer.backdropBlur && intersectionArea(rectCorners(other.bounds), polygon) > 0)
        .map((other) => other.layer.id)
      const culprit = suspects.length > 0
        ? ` Likely cause: the shadow or blur of ${suspects.join(', ')} — reduce its blur/offset or add space.`
        : blendBelow.length > 0
          ? ` Likely cause: frosted glass (backdropBlur) on ${blendBelow.join(', ')} underneath it changes how the screenshot is rasterized — remove backdropBlur there or move it out from under the screenshot.`
          : ' Something (often a shadow or a blurred glow) is drawn over it.'
      push({ severity: 'error', code: 'PROTECTED_PIXELS_ALTERED', message: `${report.occlusion.mismatchedPixels} of ${report.occlusion.comparedPixels} protected pixels of layer ${flat.layer.id} differ from the isolated reference render (max channel diff ${report.occlusion.maxChannelDiff}).${culprit}`, layerId: flat.layer.id, assetId: asset.id })
    }
    if (report && !report.source.pass) {
      const detail = report.source.mode === 'exact'
        ? `${report.source.mismatchedPixels} pixels differ from the source file at 1:1`
        : report.source.mode === 'resampled' ? `PSNR ${report.source.psnr} dB vs. a Lanczos resample` : ''
      push({ severity: report.source.mode === 'exact' ? 'error' : 'warning', code: 'SOURCE_MISMATCH', message: `Layer ${flat.layer.id}: ${detail}.`, layerId: flat.layer.id, assetId: asset.id })
    }
    // Scale advice (pure geometry).
    const displayedWidth = Math.hypot(polygon[1]!.x - polygon[0]!.x, polygon[1]!.y - polygon[0]!.y)
    const scale = displayedWidth / Math.max(1, asset.width * (flat.layer.type === 'image' ? flat.layer.crop?.width ?? 1 : 1))
    if (asset.mime !== 'image/svg+xml' && scale > 1.02) {
      push({ severity: 'warning', code: 'UPSCALED', message: `${asset.id} is shown at ${(scale * 100).toFixed(0)}% of its native width in layer ${flat.layer.id}; it will look soft. Use a larger source or a smaller placement.`, layerId: flat.layer.id, assetId: asset.id })
    }
    if (asset.purpose === 'screenshot' && displayedWidth < Math.min(page.width, page.height) * 0.18) {
      push({ severity: 'suggestion', code: 'SCREENSHOT_SMALL', message: `Screenshot ${asset.id} is only ${displayedWidth.toFixed(0)}px wide; its UI text may be unreadable.`, layerId: flat.layer.id, assetId: asset.id })
    }
    if (flat.layer.type === 'device') {
      const g = deviceGeometryFor(flat.layer, lookup)
      const radius = g.contentRadius
      if (g.capped && flat.layer.frameOptions.screenDisplay === 'rounded') {
        push({ severity: 'warning', code: 'ROUNDED_DISPLAY_CAPPED', message: `Device ${flat.layer.id} asks for real device corners (screenDisplay "rounded", ${g.requestedContentRadius.toFixed(1)}px) but protected screenshot ${asset.id} has no cornerRadius grant, so only ${radius.toFixed(1)}px (3%) is cut and the device looks squarer than intended. If the user chose real device corners, record it: set_asset_protection {assetId:"${asset.id}", grant:{effect:"cornerRadius", authorization:"<user's words>"}}. Otherwise use "preserve" (nothing cut) or "rectangle".`, layerId: flat.layer.id, assetId: asset.id })
      } else if (radius > 0) {
        push({ severity: 'info', code: 'SCREEN_CORNER_RADIUS', message: `Screenshot corners of ${flat.layer.id} are cut with radius ${radius.toFixed(1)}px (screenDisplay "${g.screenDisplay}"${g.capped ? '; capped unless the cornerRadius grant exists' : ''}). "preserve" rounds the display without cutting the screenshot.`, layerId: flat.layer.id, assetId: asset.id })
      }
    }
  }

  // --- Text ----------------------------------------------------------------
  const texts = visible.filter((flat) => flat.layer.type === 'text')
  for (const flat of texts) {
    const bounds = boundsFor(flat, measures)
    const measure = measures.get(flat.layer.id)
    const edges: string[] = []
    if (bounds.x < -0.5) edges.push(`left by ${(-bounds.x).toFixed(0)}px`)
    if (bounds.y < -0.5) edges.push(`top by ${(-bounds.y).toFixed(0)}px`)
    if (bounds.x + bounds.width > page.width + 0.5) edges.push(`right by ${(bounds.x + bounds.width - page.width).toFixed(0)}px`)
    if (bounds.y + bounds.height > page.height + 0.5) edges.push(`bottom by ${(bounds.y + bounds.height - page.height).toFixed(0)}px`)
    if (edges.length > 0) {
      push({ severity: 'warning', code: 'TEXT_OFF_CANVAS', message: `Text ${flat.layer.id} is clipped by the canvas (${edges.join(', ')}).`, layerId: flat.layer.id })
    }
    if (measure?.text && measure.text.overflowY > 0.5) {
      push({ severity: 'warning', code: 'TEXT_OVERFLOW', message: `Text ${flat.layer.id} needs ${measure.text.contentHeight}px but its box is ${measure.text.boxHeight}px (overflow ${measure.text.overflowY}px). Shorten the copy, reduce fontSize, or grow/remove the height.`, layerId: flat.layer.id })
    }
    if (measure?.text && measure.text.overflowX > 0.5) {
      push({ severity: 'warning', code: 'TEXT_OVERFLOW_X', message: `Text ${flat.layer.id} has a word wider than its box (${measure.text.overflowX}px). Widen the box or reduce fontSize.`, layerId: flat.layer.id })
    }
    if (!measure && flat.layer.type === 'text' && flat.layer.height === undefined) {
      push({ severity: 'info', code: 'TEXT_NOT_MEASURED', message: `Text ${flat.layer.id} height is estimated; render to measure it exactly.`, layerId: flat.layer.id })
    }
  }
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      const a = boundsFor(texts[i]!, measures)
      const b = boundsFor(texts[j]!, measures)
      const ratio = overlapRect(a, b) / Math.max(1, Math.min(area(a), area(b)))
      if (ratio > 0.12) {
        push({ severity: 'warning', code: 'TEXT_OVERLAP', message: `Text ${texts[i]!.layer.id} and ${texts[j]!.layer.id} overlap by ${(ratio * 100).toFixed(0)}% of the smaller box.`, layerId: texts[j]!.layer.id })
      }
    }
  }

  // --- Fonts ---------------------------------------------------------------
  for (const font of evidence.render?.fonts ?? []) issues.push(...fontIssues(page.id, font))
  for (const family of evidence.render?.fontLoadErrors ?? []) {
    push({ severity: 'error', code: 'FONT_LOAD_FAILED', message: `Imported font "${family}" failed to load in the renderer.` })
  }
  for (const src of evidence.render?.brokenImages ?? []) {
    push({ severity: 'error', code: 'IMAGE_DECODE_FAILED', message: `Image ${src} failed to decode in the renderer.` })
  }
  if ((evidence.render?.blockedRequests.length ?? 0) > 0) {
    push({ severity: 'info', code: 'NETWORK_BLOCKED', message: `Renderer blocked ${evidence.render!.blockedRequests.length} non-local request(s).` })
  }

  // --- Composition ----------------------------------------------------------
  for (const flat of visible) {
    const bounds = boundsFor(flat, measures)
    if (overlapRect(bounds, canvas) <= 0 && area(bounds) > 0) {
      push({ severity: 'warning', code: 'OFF_CANVAS', message: `Layer ${flat.layer.id} is entirely outside the canvas and invisible in the export.`, layerId: flat.layer.id })
    }
  }
  const occupied = visible
    .filter((flat) => !(flat.layer.type === 'shape' && area(boundsFor(flat, measures)) > page.width * page.height * 0.5))
    .map((flat) => boundsFor(flat, measures))
  const gap = largestEmptyBand(occupied, page.height, 'y')
  if (visible.length > 0 && gap / page.height > 0.25) {
    push({ severity: 'suggestion', code: 'EMPTY_ZONE', message: `About ${Math.round((gap / page.height) * 100)}% of the canvas height is an uninterrupted empty band. Scale up the hero element, move it, or use the zone for copy.` })
  }
  // Contrast against what is actually behind the text: the topmost opaque solid shape under its
  // centre (e.g. a bento tile), else a solid page background. Gradients and images are skipped.
  for (const flat of texts) {
    const layer = flat.layer
    if (layer.type !== 'text' || layer.box?.fill) continue
    const b = boundsFor(flat, measures)
    const centre = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    const under = visible
      .filter((other) => other.order < flat.order && other.layer.type === 'shape' && ['rect', 'pill', 'ellipse'].includes(other.layer.shape)
        && other.opacity > 0.999 && Math.abs(other.rotation) < 0.01)
      .filter((other) => { const o = boundsFor(other, measures); return centre.x >= o.x && centre.x <= o.x + o.width && centre.y >= o.y && centre.y <= o.y + o.height })
      .at(-1)
    let behind: string | null = null
    if (under && under.layer.type === 'shape') behind = typeof under.layer.fill === 'string' ? under.layer.fill : null
    else if (!under && page.background.type === 'solid') behind = page.background.color
    if (under && behind === null) continue
    const bg = behind ? luminance(behind) : null
    const fg = luminance(layer.style.color)
    if (bg !== null && fg !== null && contrast(bg, fg) < 3) {
      push({ severity: 'suggestion', code: 'LOW_CONTRAST', message: `Text ${layer.id} has a contrast ratio of ${contrast(bg, fg).toFixed(2)}:1 against ${under ? `shape ${under.layer.id}` : 'the background'} (aim for ≥ 4.5:1, ≥ 3:1 for large headlines).`, layerId: layer.id })
    }
  }

  // --- Visual system consistency (advice only) -------------------------------
  const system = project.visualSystem
  if (system?.status === 'confirmed' && !page.preview) {
    const firstFamily = (list: string) => list.split(',')[0]!.trim().replace(/^["']|["']$/g, '').toLowerCase()
    const families = new Set([system.typography.heading, system.typography.body, system.typography.accent]
      .filter((role) => role !== undefined).map((role) => firstFamily(role.fontFamily)))
    if (families.size > 0) {
      const drift = texts.filter((flat) => flat.layer.type === 'text' && !families.has(firstFamily(flat.layer.style.fontFamily)))
      if (drift.length > 0) {
        push({ severity: 'suggestion', code: 'STYLE_FONT_DRIFT', message: `Text ${drift.map((flat) => flat.layer.id).join(', ')} uses fonts outside the saved visual system (${[...families].join(', ')}). Keep the series consistent, or update the system with set_visual_system if the user changed direction.` })
      }
    }
    const wanted = system.device?.screenDisplay
    if (wanted) {
      const devices = visible.filter((flat) => flat.layer.type === 'device' && flat.layer.assetId)
      const off = devices.filter((flat) => flat.layer.type === 'device' && deviceGeometryFor(flat.layer, lookup).screenDisplay !== wanted)
      if (off.length > 0) {
        push({ severity: 'suggestion', code: 'STYLE_DEVICE_DRIFT', message: `Device ${off.map((flat) => flat.layer.id).join(', ')} does not use the visual system's screen display "${wanted}" (frameOptions.screenDisplay).` })
      }
    }
  }
  return issues
}

function fontIssues(pageId: string, font: FontReport): Issue[] {
  const used = font.used.map((entry) => `${entry.family}${entry.custom ? ' (imported)' : ''} ×${entry.glyphs}`).join(', ')
  switch (font.status) {
    case 'missing':
      return [{ severity: 'warning', code: 'FONT_MISSING', pageId, layerId: font.layerId, message: `None of the requested fonts (${font.requested.join(', ')}) are available for text ${font.layerId}; it rendered with ${used}. Import the font file (purpose "font") or choose an installed font.` }]
    case 'fallback':
      return [{ severity: 'warning', code: 'FONT_FALLBACK', pageId, layerId: font.layerId, message: `Primary font "${font.requested[0]}" is not available for text ${font.layerId}; rendered with ${used}.` }]
    case 'partial-fallback':
      return [{ severity: 'info', code: 'FONT_PARTIAL_FALLBACK', pageId, layerId: font.layerId, message: `Some glyphs of text ${font.layerId} are not in "${font.requested[0]}" and fell back: ${used}. Add a font with that script (e.g. a CJK family) to the fontFamily list to control it.` }]
    default:
      return []
  }
}

/** Largest band along an axis not covered by any box (within [0, size]). */
export function largestEmptyBand(boxes: Rect[], size: number, axis: 'x' | 'y'): number {
  const spans = boxes
    .map((box) => (axis === 'y' ? [box.y, box.y + box.height] : [box.x, box.x + box.width]) as [number, number])
    .map(([a, b]) => [Math.max(0, a), Math.min(size, b)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0])
  let cursor = 0
  let largest = 0
  for (const [start, end] of spans) {
    if (start > cursor) largest = Math.max(largest, start - cursor)
    cursor = Math.max(cursor, end)
  }
  return Math.max(largest, size - cursor)
}

export function integrityIssues(integrity: AssetIntegrity[]): Issue[] {
  return integrity
    .filter((item) => !item.exists || !item.sha256Match)
    .map((item) => ({
      severity: 'error' as const,
      code: item.exists ? 'ASSET_MODIFIED' : 'ASSET_MISSING',
      assetId: item.assetId,
      message: item.exists
        ? `Asset file ${item.file} no longer matches its recorded SHA-256 (modified after import). Re-import the original.`
        : `Asset file ${item.file} is missing from the project.`,
    }))
}
