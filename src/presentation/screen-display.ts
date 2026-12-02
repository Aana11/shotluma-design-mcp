/**
 * Screen display decision and transparency.
 *
 * Who decides how a screenshot sits in its device: the device layer's own choice, else the
 * page's, else the project's preference (visualSystem.screenDisplayPreference), else the safe
 * default "preserve". Choosing a mode is a presentation preference only — it never grants a
 * protection effect. "rounded" still cuts at most 3% of the shorter side of a protected
 * screenshot until the user grants cornerRadius for that asset.
 *
 * The same report feeds inspect_design, validate_design, export reports and the Studio panel.
 */
import {
  clipPolygon, deviceGeometryFor, flattenLayers, imageContentRect, intersectionArea, polygonArea, protectedContentPolygon, rectCorners, sourceAspect,
  type AssetLookup, type DeviceGeometry, type FlatLayer,
} from '../engine/geometry.js'
import { isProtected, layerAssetId } from '../engine/protection.js'
import type { Asset, DeviceLayer, Layer, Page, Project, ScreenDisplay } from '../engine/schema.js'
import type { FidelityReport } from '../validation/fidelity.js'
import type { AssetIntegrity, Issue } from '../validation/validate.js'

const assetLookup = (project: Project): AssetLookup => {
  const map = new Map(project.assets.map((asset) => [asset.id, asset]))
  return (id) => map.get(id)
}

export const SAFE_DEFAULT_DISPLAY: ScreenDisplay = 'preserve'

export type ChoiceLevel = 'layer' | 'page' | 'project' | 'default' | 'legacy'
export type ResolvedChoice = {
  mode: ScreenDisplay
  level: ChoiceLevel
  chosenBy: 'user' | 'ai' | 'art-direction' | 'engine'
  reason?: string
}

/** Plain-language guide shared by the MCP tools, the skill and Studio. */
export const SCREEN_DISPLAY_GUIDE = {
  modes: {
    rectangle: {
      name: 'Rectangle', nameZh: '原始矩形',
      plain: 'The screenshot exactly as captured: a sharp-cornered rectangle. Nothing is cut or covered.',
      plainZh: '截图保持拍下时的样子：直角矩形，任何像素都不裁、不盖。',
      cuts: 'nothing',
      bestFor: ['web and desktop screenshots', 'frameless cards', 'documentation, tutorials, release notes', 'editorial or technical looks', 'screenshots with content right in the corners'],
      needsGrant: false,
    },
    preserve: {
      name: 'Complete (recommended default)', nameZh: '完整保留（默认推荐）',
      plain: 'A realistic rounded device screen with the whole screenshot kept inside it. A thin band in the screenshot\'s own edge colors fills the rounded corners. Nothing is cut.',
      plainZh: '像真实设备一样的圆角屏幕，整张截图完整放在屏幕里，圆角处用截图自身的边缘色填充一圈细边。不裁掉任何像素。',
      cuts: 'nothing',
      bestFor: ['any purpose when unsure', 'App Store / Play Store screenshots', 'series that must stay consistent', 'generating directly without questions'],
      needsGrant: false,
    },
    rounded: {
      name: 'Real device corners', nameZh: '真实设备圆角',
      plain: 'The screen\'s real rounded corners are cut into the screenshot itself, like a photo of a real phone. The pixels in the four corners are hidden.',
      plainZh: '把真实设备的屏幕圆角直接切在截图上，像真机照片一样。四个角的像素会被切掉、不可见。',
      cuts: 'corner pixels of the screenshot (about 1–3% of its area on phones)',
      bestFor: ['hero and launch visuals where realism matters', 'premium / cinematic / product-sculpture directions', 'screenshots whose corners are plain background (status bar, empty margins)'],
      needsGrant: true,
      grantNote: 'On protected screenshots this needs the user\'s cornerRadius permission for that screenshot. Without it the corners are limited to 3% of the shorter side and a ROUNDED_DISPLAY_CAPPED warning is shown.',
    },
  },
  recommend: [
    'No answer from the user, or they asked to generate directly: use "preserve" without asking. It is safe for every purpose.',
    'Store listings and multi-page series: "preserve" (or "rounded" if the user wants real devices and grants it), the same mode on every page.',
    'Web/desktop products, documentation, frameless cards, editorial/technical directions: "rectangle".',
    'Hero, launch, premium, cinematic or product-sculpture visuals: recommend "rounded" for realism, say that the corner pixels will be hidden, check the corners have no content (preview_screen_display reports this), and ask for the cornerRadius permission. Keep "preserve" if the user declines.',
    'An art direction or visual style never implies permission to cut, rotate, tilt or cover a screenshot. Ask separately and record it with set_asset_protection.',
  ],
  precedence: 'device layer choice > page choice > project preference (visualSystem.screenDisplayPreference) > safe default "preserve".',
} as const

/** A device layer chose its own presentation (screenDisplay, or the legacy screenCorners knob). */
export const hasOwnDisplay = (layer: DeviceLayer) => Boolean(layer.frameOptions.screenDisplay) || layer.frameOptions.screenCorners !== 'auto'

export function resolveChoice(project: Project, page: Page, layer: DeviceLayer): ResolvedChoice {
  const o = layer.frameOptions
  if (o.screenDisplay) return { mode: o.screenDisplay, level: 'layer', chosenBy: o.screenDisplaySource ?? 'ai', ...(o.screenDisplayReason ? { reason: o.screenDisplayReason } : {}) }
  if (o.screenCorners !== 'auto') return { mode: o.screenCorners === 'clip' ? 'rounded' : 'preserve', level: 'legacy', chosenBy: 'ai', reason: `legacy screenCorners "${o.screenCorners}"` }
  const pageChoice = page.screenDisplay
  if (pageChoice) return { mode: pageChoice.mode, level: 'page', chosenBy: pageChoice.source, ...(pageChoice.reason ? { reason: pageChoice.reason } : {}) }
  const projectChoice = project.visualSystem?.screenDisplayPreference
  if (projectChoice) return { mode: projectChoice.mode, level: 'project', chosenBy: projectChoice.source, ...(projectChoice.reason ? { reason: projectChoice.reason } : {}) }
  return { mode: SAFE_DEFAULT_DISPLAY, level: 'default', chosenBy: 'engine', reason: 'safe default: the whole screenshot is kept' }
}

/**
 * The page as it is drawn: devices without their own choice get the inherited mode written
 * into frameOptions. Returns the same object when nothing is inherited (all 0.3 projects).
 */
export function effectivePage(project: Project, page: Page): Page {
  const inherited = page.screenDisplay?.mode ?? project.visualSystem?.screenDisplayPreference?.mode
  if (!inherited) return page
  const visit = (layers: Layer[]): Layer[] => layers.map((layer) => {
    if (layer.type === 'group') return { ...layer, children: visit(layer.children) }
    if (layer.type === 'device' && !hasOwnDisplay(layer)) return { ...layer, frameOptions: { ...layer.frameOptions, screenDisplay: inherited } }
    return layer
  })
  return { ...page, layers: visit(page.layers) }
}

export function effectiveProject(project: Project): Project {
  if (!project.visualSystem?.screenDisplayPreference && !project.pages.some((page) => page.screenDisplay)) return project
  return { ...project, pages: project.pages.map((page) => effectivePage(project, page)) }
}

const round = (value: number) => Math.round(value * 100) / 100

/** Pixels hidden by rounded corners: each corner of radius r hides r²(1 − π/4). */
export function cornerCut(geometry: DeviceGeometry): { displayPx: number; percentOfScreenshot: number } {
  const hidden = geometry.contentCorners.reduce((sum, r) => sum + r * r * (1 - Math.PI / 4), 0)
  const area = geometry.screen.width * geometry.screen.height
  return { displayPx: Math.round(hidden), percentOfScreenshot: area > 0 ? round((hidden / area) * 100) : 0 }
}

export type PresentationEntry = {
  layerId: string
  layerType: 'device' | 'image'
  assetId: string
  assetName?: string
  protected: boolean
  requested?: ResolvedChoice
  effective: {
    mode: ScreenDisplay | 'image'
    screenMode: ScreenDisplay
    reason: string
    cornerRadiusPx: number
    requestedCornerRadiusPx?: number
    capped: boolean
    cornerPixelsHidden: number
    percentHidden: number
  }
  matchesRequest: boolean
  mismatch?: string
  alterations: {
    rotationDeg: number
    perspective: boolean
    crop: boolean
    covered: 'no' | 'yes' | 'not-checked'
    opacity: number
    scale: number
    resampling: '1:1' | 'downscaled' | 'upscaled'
    previewScale?: number
    previewResampling?: '1:1' | 'downscaled' | 'upscaled'
  }
  authorizations: { effect: string; authorization: string; grantedAt: string }[]
  integrity?: { fileExists: boolean; sha256Match: boolean }
  pixelCheck?: { coveredPixels: number; pass: boolean; sourceMode: string; sourcePass: boolean }
  warnings: string[]
  summary: string
}

function displayScale(flat: FlatLayer, lookup: AssetLookup, asset: Asset): number {
  const polygon = protectedContentPolygon(flat, lookup)
  if (!polygon) return 1
  const shown = Math.hypot(polygon[1]!.x - polygon[0]!.x, polygon[1]!.y - polygon[0]!.y)
  const native = asset.width * (flat.layer.type === 'image' ? flat.layer.crop?.width ?? 1 : 1)
  return native > 0 ? shown / native : 1
}

/**
 * One entry per visible layer that shows a screenshot/logo/image asset. `page` is the stored page;
 * the effective (inherited) presentation is resolved here.
 */
export function presentationReport(
  project: Project,
  page: Page,
  evidence: { integrity?: AssetIntegrity[]; fidelity?: FidelityReport[]; issues?: Issue[]; previewScale?: number } = {},
): PresentationEntry[] {
  const lookup = assetLookup(project)
  const drawn = effectivePage(project, page)
  const storedById = new Map(flattenLayers(page, lookup).map((flat) => [flat.layer.id, flat.layer]))
  const flats = flattenLayers(drawn, lookup)
  const canvas = rectCorners({ x: 0, y: 0, width: page.width, height: page.height })
  const out: PresentationEntry[] = []
  for (const flat of flats) {
    const assetId = layerAssetId(flat.layer)
    const asset = assetId ? lookup(assetId) : undefined
    if (!asset || !flat.visible || (flat.layer.type !== 'device' && flat.layer.type !== 'image')) continue
    if (asset.purpose !== 'screenshot' && !isProtected(asset)) continue
    const stored = storedById.get(flat.layer.id)
    const scale = displayScale(flat, lookup, asset)
    const warnings: string[] = []
    const layerIssues = (evidence.issues ?? []).filter((issue) => issue.layerId === flat.layer.id)
    for (const issue of layerIssues) if (issue.severity === 'error' || issue.severity === 'warning') warnings.push(`${issue.code}: ${issue.message}`)
    const fidelity = evidence.fidelity?.find((report) => report.layerId === flat.layer.id)
    const integrity = evidence.integrity?.find((item) => item.assetId === asset.id)
    const polygon = protectedContentPolygon(flat, lookup)
    const area = polygon ? polygonArea(polygon) : 0
    const canvasClipped = polygon && area > 0 && polygonArea(clipPolygon(polygon, canvas)) / area < 0.9999
    const occluded = (fidelity?.occlusion.mismatchedPixels ?? 0) > 0 || layerIssues.some((issue) => issue.code === 'PROTECTED_OCCLUDED' || issue.code === 'PROTECTED_PIXELS_ALTERED')
    const overlapping = polygon && flats.some((other) => other.visible && other.layer.type !== 'group' && other.order > flat.order && intersectionArea(other.corners, polygon) > 0.5)
    const base = {
      layerId: flat.layer.id,
      assetId: asset.id,
      assetName: asset.name,
      protected: isProtected(asset),
      authorizations: Object.entries(asset.protection.grants).map(([effect, grant]) => ({ effect, authorization: grant!.authorization, grantedAt: grant!.grantedAt })),
      ...(integrity ? { integrity: { fileExists: integrity.exists, sha256Match: integrity.sha256Match } } : {}),
      ...(fidelity ? { pixelCheck: { coveredPixels: fidelity.occlusion.mismatchedPixels, pass: fidelity.occlusion.pass, sourceMode: fidelity.source.mode, sourcePass: fidelity.source.pass } } : {}),
    }
    const resampling = (value: number) => Math.abs(value - 1) < 0.005 ? '1:1' : value < 1 ? 'downscaled' : 'upscaled'
    const alterations: PresentationEntry['alterations'] = {
      rotationDeg: round(((flat.rotation % 360) + 540) % 360 - 180),
      perspective: Boolean((flat.layer.type === 'device' || flat.layer.type === 'image') && flat.layer.perspective && (flat.layer.perspective.rotateX !== 0 || flat.layer.perspective.rotateY !== 0)),
      crop: Boolean(canvasClipped) || flat.layer.type === 'image' && (flat.layer.fit === 'cover' || Boolean(flat.layer.crop)),
      covered: occluded ? 'yes' : fidelity?.occlusion.pass || evidence.issues && !overlapping ? 'no' : 'not-checked',
      opacity: round(flat.opacity),
      scale: round(scale),
      resampling: resampling(scale),
      ...(evidence.previewScale !== undefined ? { previewScale: round(scale * evidence.previewScale), previewResampling: resampling(scale * evidence.previewScale) } : {}),
    }
    if (flat.layer.type === 'device' && stored?.type === 'device') {
      const requested = resolveChoice(project, page, stored)
      const g = deviceGeometryFor(flat.layer, lookup)
      const cut = cornerCut(g)
      let mismatch: string | undefined
      if (requested.mode !== g.screenDisplay) mismatch = `Requested "${requested.mode}" but "${g.screenDisplay}" is drawn.`
      else if (g.capped) mismatch = `Requested real device corners (${round(g.requestedContentRadius)}px) but only ${round(g.contentRadius)}px are cut: the user has not granted cornerRadius for ${asset.id}, so the corners are limited to 3%. The device looks squarer than requested.`
      if (mismatch && !warnings.some((w) => w.startsWith('ROUNDED_DISPLAY_CAPPED'))) warnings.push(`SCREEN_DISPLAY_MISMATCH: ${mismatch}`)
      const where = requested.level === 'default' ? 'safe default' : requested.level === 'legacy' ? 'legacy setting' : `${requested.level}-level choice by ${requested.chosenBy}`
      const summary = g.screenDisplay === 'rounded'
        ? `Real device corners (${where}): ${round(g.contentRadius)}px radius${g.capped ? ' (capped, no permission)' : ''}, about ${cut.percentOfScreenshot}% of the screenshot hidden in the corners.`
        : g.screenDisplay === 'preserve'
          ? `Complete screenshot in a rounded screen (${where}): nothing cut.`
          : `Original rectangle (${where}): nothing cut.`
      out.push({
        ...base,
        layerType: 'device',
        requested,
        effective: { mode: g.screenDisplay, screenMode: g.screenDisplay, reason: requested.reason ?? where, cornerRadiusPx: round(g.contentRadius), requestedCornerRadiusPx: round(g.requestedContentRadius), capped: g.capped, cornerPixelsHidden: cut.displayPx, percentHidden: cut.percentOfScreenshot },
        matchesRequest: !mismatch,
        ...(mismatch ? { mismatch } : {}),
        alterations,
        warnings,
        summary,
      })
    } else if (flat.layer.type === 'image') {
      const content = imageContentRect(flat.size, sourceAspect(asset, flat.layer.crop), flat.layer.fit)
      const radius = Math.min(flat.layer.cornerRadius, isProtected(asset) && !asset.protection.grants.cornerRadius ? 0.03 * Math.min(content.width, content.height) : Number.POSITIVE_INFINITY)
      const hidden = 4 * radius * radius * (1 - Math.PI / 4)
      const capped = radius + 1e-9 < flat.layer.cornerRadius
      out.push({
        ...base,
        layerType: 'image',
        effective: { mode: 'image', screenMode: radius > 0 ? 'rounded' : 'rectangle', reason: radius > 0 ? 'The image layer sets its corner treatment.' : 'The screenshot is presented as a rectangular card with complete corners.', cornerRadiusPx: round(radius), requestedCornerRadiusPx: round(flat.layer.cornerRadius), capped, cornerPixelsHidden: Math.round(hidden), percentHidden: round((hidden / Math.max(1, content.width * content.height)) * 100) },
        matchesRequest: !capped,
        ...(capped ? { mismatch: `Requested ${flat.layer.cornerRadius}px card corners, ${round(radius)}px drawn (no cornerRadius permission).` } : {}),
        alterations,
        warnings,
        summary: `Screenshot as an image card${radius > 0 ? ` with ${round(radius)}px corners` : ''}${alterations.crop ? ', cropped (permission recorded)' : ''}.`,
      })
    }
  }
  return out
}
