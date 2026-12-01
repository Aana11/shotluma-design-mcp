/**
 * Zoomed, real-render comparison of the three screen display modes for one device.
 *
 * Each mode is rendered by the export renderer (same code path as the final image) with the
 * device alone on a neutral canvas, then the top-left screen corner is cropped and enlarged.
 * The original screenshot corner is shown at the same scale, and the corner area a mode hides
 * is outlined. A pixel analysis of the screenshot's own corners says whether real device
 * corners would hide visible content. Nothing here changes the project.
 */
import sharp, { type OverlayOptions } from 'sharp'
import { deviceGeometryFor, type AssetLookup } from '../engine/geometry.js'
import { isProtected } from '../engine/protection.js'
import type { Asset, DeviceLayer, Page, Project, ScreenDisplay } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { readVerifiedAsset, type Renderer } from '../renderer/renderer.js'
import { cornerCut, effectivePage, resolveChoice, SCREEN_DISPLAY_GUIDE, type ResolvedChoice } from './screen-display.js'

export type DisplayVariant = 'original' | ScreenDisplay | 'rounded-with-permission'

export type DisplayPanel = {
  variant: DisplayVariant
  title: string
  note: string
  cornerRadiusPx: number
  percentHidden: number
  capped: boolean
  png: Buffer
}

export type CornerContent = { verdict: 'plain' | 'some-content' | 'content'; meanDifference: number; differingShare: number }

export type DisplayPreview = {
  pageId: string
  layerId: string
  assetId: string
  current: ResolvedChoice & { drawn: ScreenDisplay }
  permission: { needed: boolean; granted: boolean; authorization?: string }
  cornerContent: CornerContent
  panels: DisplayPanel[]
  zoom: number
}

const lookupOf = (assets: Asset[]): AssetLookup => {
  const map = new Map(assets.map((asset) => [asset.id, asset]))
  return (id) => map.get(id)
}

function findDevice(project: Project, pageId?: string, layerId?: string): { page: Page; layer: DeviceLayer } {
  const pages = pageId ? project.pages.filter((page) => page.id === pageId) : project.pages
  if (pageId && pages.length === 0) throw new DesignError('PAGE_NOT_FOUND', `Page ${pageId} does not exist.`)
  for (const page of pages) {
    const stack = [...page.layers]
    while (stack.length > 0) {
      const layer = stack.shift()!
      if (layer.type === 'group') stack.unshift(...layer.children)
      else if (layer.type === 'device' && layer.assetId && (!layerId || layer.id === layerId)) return { page, layer }
    }
  }
  throw new DesignError('LAYER_NOT_FOUND', layerId ? `Device layer ${layerId} with a screenshot was not found.` : 'No device layer with a screenshot was found.')
}

/** How much visible content sits in the area real device corners would hide (source pixels). */
export async function analyseCorners(projectDir: string, asset: Asset, radiusSourcePx: number): Promise<CornerContent> {
  const r = Math.max(1, Math.floor(radiusSourcePx))
  if (asset.mime === 'image/svg+xml' || r < 2) return { verdict: 'plain', meanDifference: 0, differingShare: 0 }
  const bytes = await readVerifiedAsset(projectDir, asset)
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const w = info.width
  const h = info.height
  const rr = Math.min(r, Math.floor(w / 2), Math.floor(h / 2))
  let total = 0
  let differing = 0
  let sum = 0
  // Four corners; compare each hidden pixel with the colour just inside the corner along the edge.
  const corners: [number, number, number, number][] = [[0, 0, 1, 1], [w - 1, 0, -1, 1], [w - 1, h - 1, -1, -1], [0, h - 1, 1, -1]]
  for (const [cx, cy, dx, dy] of corners) {
    const refX = cx + dx * rr
    const refY = cy + dy * Math.floor(rr / 3)
    const o = (refY * w + refX) * 4
    const ref = [data[o]!, data[o + 1]!, data[o + 2]!]
    for (let j = 0; j < rr; j += 1) {
      for (let i = 0; i < rr; i += 1) {
        // Hidden iff outside the quarter circle centred at (rr, rr) in corner-local coordinates.
        if ((rr - i - 0.5) ** 2 + (rr - j - 0.5) ** 2 <= rr * rr) continue
        const p = ((cy + dy * j) * w + (cx + dx * i)) * 4
        const diff = (Math.abs(data[p]! - ref[0]!) + Math.abs(data[p + 1]! - ref[1]!) + Math.abs(data[p + 2]! - ref[2]!)) / 3
        total += 1
        sum += diff
        if (diff > 24) differing += 1
      }
    }
  }
  const meanDifference = total > 0 ? Math.round((sum / total) * 10) / 10 : 0
  const differingShare = total > 0 ? Math.round((differing / total) * 1000) / 1000 : 0
  const verdict = differingShare > 0.12 || meanDifference > 18 ? 'content' : differingShare > 0.02 ? 'some-content' : 'plain'
  return { verdict, meanDifference, differingShare }
}

const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export async function previewScreenDisplay(renderer: Renderer, projectDir: string, project: Project, input: { pageId?: string; layerId?: string }): Promise<DisplayPreview> {
  const { page, layer } = findDevice(project, input.pageId, input.layerId)
  const drawnLayer = (() => {
    const drawn = effectivePage(project, page)
    const stack = [...drawn.layers]
    while (stack.length > 0) {
      const item = stack.shift()!
      if (item.type === 'group') stack.unshift(...item.children)
      else if (item.id === layer.id && item.type === 'device') return item
    }
    return layer
  })()
  const lookup = lookupOf(project.assets)
  const asset = lookup(layer.assetId!)!
  const granted = Boolean(asset.protection.grants.cornerRadius)
  const needed = isProtected(asset) && !granted
  const permittedAssets = project.assets.map((item) => (item.id === asset.id ? { ...item, protection: { ...item.protection, grants: { ...item.protection.grants, cornerRadius: { authorization: 'preview only', grantedAt: '' } } } } : item))
  const pad = Math.round(Math.max(24, layer.width * 0.04))
  const variants: (ScreenDisplay | 'rounded-with-permission')[] = needed ? ['rectangle', 'preserve', 'rounded', 'rounded-with-permission'] : ['rectangle', 'preserve', 'rounded']

  const variantLayer = (mode: ScreenDisplay): DeviceLayer => {
    const { shadow: _shadow, shadows: _shadows, perspective: _perspective, ...rest } = layer
    return { ...rest, x: pad, y: pad, rotation: 0, opacity: 1, visible: true, frameOptions: { ...layer.frameOptions, screenDisplay: mode, screenCorners: 'auto' } }
  }
  // Common crop anchored at the display's top-left corner, large enough for the real (uncapped) radius.
  const realGeometry = deviceGeometryFor(variantLayer('rounded'), lookupOf(permittedAssets))
  const cropSide = Math.max(40, Math.ceil(realGeometry.requestedContentRadius * 1.7))
  const cropX = Math.max(0, Math.floor(pad + realGeometry.display.x - cropSide * 0.22))
  const cropY = Math.max(0, Math.floor(pad + realGeometry.display.y - cropSide * 0.22))
  const zoom = Math.max(2, Math.min(8, Math.round(300 / cropSide)))
  const panelSize = cropSide * zoom

  const panels: DisplayPanel[] = []
  const overlay = (x: number, y: number, r: number) => {
    if (r <= 0.5) return ''
    const X = (x - cropX) * zoom
    const Y = (y - cropY) * zoom
    const R = r * zoom
    return `<path d="M${X} ${Y} L${X + R} ${Y} A${R} ${R} 0 0 0 ${X} ${Y + R} Z" fill="rgba(255,45,85,0.45)" stroke="#ff2d55" stroke-width="2"/>`
  }

  // Original screenshot corner at the displayed scale (no frame, nothing cut).
  {
    const g = deviceGeometryFor(variantLayer('rectangle'), lookup)
    const bytes = await readVerifiedAsset(projectDir, asset)
    const scaled = await sharp(bytes).resize({ width: Math.max(1, Math.round(g.screen.width)), height: Math.max(1, Math.round(g.screen.height)), fit: 'fill' }).png().toBuffer()
    const left = Math.round(pad + g.screen.x) - cropX
    const top = Math.round(pad + g.screen.y) - cropY
    const visibleW = Math.min(cropSide - Math.max(0, left), Math.round(g.screen.width))
    const visibleH = Math.min(cropSide - Math.max(0, top), Math.round(g.screen.height))
    const tile = await sharp(scaled).extract({ left: 0, top: 0, width: Math.max(1, visibleW), height: Math.max(1, visibleH) }).toBuffer()
    const canvas = await sharp({ create: { width: cropSide, height: cropSide, channels: 4, background: '#e9ebef' } })
      .composite([{ input: tile, left: Math.max(0, left), top: Math.max(0, top) }]).png().toBuffer()
    panels.push({ variant: 'original', title: 'Original screenshot', note: 'Your file, unchanged.', cornerRadiusPx: 0, percentHidden: 0, capped: false, png: await sharp(canvas).resize({ width: panelSize, height: panelSize, kernel: 'nearest' }).png().toBuffer() })
  }

  for (const variant of variants) {
    const mode: ScreenDisplay = variant === 'rounded-with-permission' ? 'rounded' : variant
    const assets = variant === 'rounded-with-permission' ? permittedAssets : project.assets
    const device = variantLayer(mode)
    const g = deviceGeometryFor(device, lookupOf(assets))
    const width = Math.ceil(layer.width + 2 * pad)
    const height = Math.ceil(g.height + 2 * pad)
    const temp: Page = { id: 'pg_display_preview', name: 'display preview', width, height, background: { type: 'solid', color: '#e9ebef' }, layers: [device] }
    const render = await renderer.renderPage({ projectDir, project: { ...project, assets, pages: [temp] }, page: temp, html: { mode: 'full' }, screenshot: true, measure: false, checkFonts: false })
    const w = Math.min(cropSide, width - cropX)
    const h = Math.min(cropSide, height - cropY)
    const crop = await sharp(render.png!).extract({ left: cropX, top: cropY, width: w, height: h }).png().toBuffer()
    const enlarged = await sharp(crop).resize({ width: w * zoom, height: h * zoom, kernel: 'nearest' }).png().toBuffer()
    const cut = cornerCut(g)
    const r = g.contentCorners[0]
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * zoom}" height="${h * zoom}">${overlay(pad + g.screen.x, pad + g.screen.y, r)}</svg>`
    const png = await sharp(enlarged).composite([{ input: Buffer.from(svg), left: 0, top: 0 }]).png().toBuffer()
    const guide = SCREEN_DISPLAY_GUIDE.modes[mode]
    const title = variant === 'rounded-with-permission' ? 'Real corners, if allowed' : variant === 'rounded' && needed ? 'Real corners, now' : mode === 'preserve' ? 'Complete (default)' : guide.name
    const note = mode === 'rounded'
      ? `${Math.round(g.contentRadius)}px corners${g.capped ? ', limited to 3% (no permission)' : ''}. About ${cut.percentOfScreenshot}% of the screenshot is hidden (red).`
      : mode === 'preserve' ? 'Rounded screen, whole screenshot kept. Nothing is cut.' : 'Sharp corners, as captured. Nothing is cut.'
    panels.push({ variant, title, note, cornerRadiusPx: Math.round(g.contentRadius * 10) / 10, percentHidden: cut.percentOfScreenshot, capped: g.capped, png })
  }

  const scale = realGeometry.screen.width / Math.max(1, asset.width)
  const cornerContent = await analyseCorners(projectDir, asset, realGeometry.requestedContentRadius / Math.max(1e-6, scale))
  const requested = resolveChoice(project, page, layer)
  return {
    pageId: page.id,
    layerId: layer.id,
    assetId: asset.id,
    current: { ...requested, drawn: deviceGeometryFor(drawnLayer, lookup).screenDisplay },
    permission: { needed, granted, ...(granted ? { authorization: asset.protection.grants.cornerRadius!.authorization } : {}) },
    cornerContent,
    panels,
    zoom,
  }
}

/** One labelled sheet of all panels (for clients without Studio). */
export async function displayPreviewSheet(preview: DisplayPreview): Promise<Buffer> {
  const gap = 28
  const pad = 40
  const label = 118
  const size = preview.panels[0] ? (await sharp(preview.panels[0].png).metadata()).width ?? 300 : 300
  const width = pad * 2 + preview.panels.length * size + (preview.panels.length - 1) * gap
  const height = pad * 2 + label + size
  const composites: OverlayOptions[] = []
  const perLine = Math.max(20, Math.floor(size / 8.6))
  const wrap = (text: string) => {
    const lines: string[] = ['']
    for (const word of text.split(' ')) {
      const current = lines[lines.length - 1]!
      if (current && (current + ' ' + word).length > perLine) lines.push(word)
      else lines[lines.length - 1] = current ? `${current} ${word}` : word
    }
    return lines.slice(0, 3)
  }
  preview.panels.forEach((panel, index) => {
    const x = pad + index * (size + gap)
    const notes = wrap(panel.note).map((line, i) => `<text x="0" y="${60 + i * 21}" font-family="sans-serif" font-size="16" fill="#57606a">${escapeXml(line)}</text>`).join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${label}"><text x="0" y="28" font-family="sans-serif" font-size="22" font-weight="700" fill="#1f2328">${escapeXml(panel.title)}</text>${notes}</svg>`
    composites.push({ input: Buffer.from(svg), left: x, top: pad }, { input: panel.png, left: x, top: pad + label })
  })
  return sharp({ create: { width, height, channels: 4, background: '#ffffff' } }).composite(composites).png().toBuffer()
}
