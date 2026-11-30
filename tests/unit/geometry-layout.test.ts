import { describe, expect, it } from 'vitest'
import {
  clipPolygon, deviceGeometry, deviceWidthForHeight, flattenLayers, imageContentRect, polygonArea, rectCorners,
} from '../../src/engine/geometry.js'
import { applyOperations, assetLookup } from '../../src/engine/operations.js'
import { DEVICE_FRAMES } from '../../src/engine/schema.js'
import { generateLayouts, LAYOUT_STYLES, type LayoutStyle } from '../../src/layout/layouts.js'
import { buildPageHtml, RENDER_ORIGIN } from '../../src/renderer/html.js'
import { validatePage } from '../../src/validation/validate.js'
import { emptyProject, fakeAsset, limits } from '../helpers.js'

const ASPECTS = [1080 / 2340, 1179 / 2556, 2048 / 1536, 1536 / 2048, 1920 / 1200, 1, 400 / 300]

describe('device geometry', () => {
  it('gives every frame a screen with exactly the screenshot aspect ratio', () => {
    for (const frame of DEVICE_FRAMES) {
      for (const aspect of ASPECTS) {
        const g = deviceGeometry(frame, 777, aspect)
        expect(g.screen.width / g.screen.height).toBeCloseTo(aspect, 9)
        expect(g.screen.x).toBeGreaterThanOrEqual(0)
        expect(g.screen.x + g.screen.width).toBeLessThanOrEqual(g.width + 1e-9)
        expect(g.screen.y + g.screen.height).toBeLessThanOrEqual(g.height + 1e-9)
      }
    }
  })

  it('inset corners: rounded display, concentric body, screenshot corners never cut', () => {
    for (const frame of ['phone', 'tablet', 'thin', 'laptop'] as const) {
      for (const aspect of ASPECTS) {
        const g = deviceGeometry(frame, 600, aspect)
        expect(g.cornerMode).toBe('inset')
        expect(g.contentRadius).toBe(0)
        expect(g.displayRadius).toBeGreaterThan(0)
        // top-left screenshot corner must lie inside the display's rounded corner circle
        const cx = g.display.x + g.displayRadius
        const cy = g.display.y + g.displayRadius
        expect(Math.hypot(g.screen.x - cx, g.screen.y - cy)).toBeLessThanOrEqual(g.displayRadius + 1e-9)
        if (frame !== 'laptop') expect(g.bodyRadius).toBeCloseTo(g.displayRadius + (g.display.x - g.body.x), 9)
      }
    }
  })

  it('clip corners are capped on protected screenshots unless granted', () => {
    const capped = deviceGeometry('phone', 600, 0.46, { screenCorners: 'clip' }, { clipCapRatio: 0.03 })
    const granted = deviceGeometry('phone', 600, 0.46, { screenCorners: 'clip' }, { clipCapRatio: Number.POSITIVE_INFINITY })
    expect(capped.contentRadius).toBeCloseTo(0.03 * capped.screen.width, 6)
    expect(granted.contentRadius).toBeGreaterThan(capped.contentRadius * 3)
    expect(capped.screen.width / capped.screen.height).toBeCloseTo(0.46, 9)
  })

  it('inverts height → width', () => {
    for (const frame of DEVICE_FRAMES) {
      const width = deviceWidthForHeight(frame, 1500, 0.46)
      expect(deviceGeometry(frame, width, 0.46).height).toBeCloseTo(1500, 6)
    }
  })

  it('fits images with contain/cover/fill', () => {
    expect(imageContentRect({ width: 400, height: 400 }, 2, 'contain')).toEqual({ x: 0, y: 100, width: 400, height: 200 })
    expect(imageContentRect({ width: 400, height: 400 }, 2, 'cover')).toEqual({ x: -200, y: 0, width: 800, height: 400 })
    expect(imageContentRect({ width: 400, height: 100 }, 2, 'fill')).toEqual({ x: 0, y: 0, width: 400, height: 100 })
  })

  it('clips polygons', () => {
    const a = rectCorners({ x: 0, y: 0, width: 100, height: 100 })
    const b = rectCorners({ x: 50, y: 50, width: 100, height: 100 })
    expect(polygonArea(clipPolygon(a, b))).toBeCloseTo(2500, 6)
  })

  it('resolves rotated group transforms', () => {
    const project = applyOperations(emptyProject(), [
      { op: 'add_page', page: { id: 'p', width: 1000, height: 1000 } },
      { op: 'add_layer', pageId: 'p', layer: { id: 'g', type: 'group', x: 100, y: 100, width: 200, height: 200, rotation: 90, children: [{ id: 's', type: 'shape', shape: 'rect', x: 0, y: 0, width: 100, height: 100 }] } },
    ], limits).project
    const child = flattenLayers(project.pages[0]!, assetLookup(project)).find((flat) => flat.layer.id === 's')!
    expect(child.rotation).toBe(90)
    expect(child.bounds.x).toBeCloseTo(200, 6)
    expect(child.bounds.y).toBeCloseTo(100, 6)
  })
})

describe('layout engine', () => {
  const canvases = [[1080, 1920], [1080, 1350], [1290, 2796], [1920, 1080], [1920, 1280], [777, 1333], [2400, 900]] as const
  const sets = {
    phone1: [fakeAsset('as_p1', 1080, 2340)],
    phone2: [fakeAsset('as_p1', 1080, 2340), fakeAsset('as_p2', 1179, 2556)],
    phone3: [fakeAsset('as_p1', 1080, 2340), fakeAsset('as_p2', 1080, 2340), fakeAsset('as_p3', 1080, 2340)],
    mixed: [fakeAsset('as_t', 2048, 1536), fakeAsset('as_d', 1920, 1200)],
    many: Array.from({ length: 6 }, (_, i) => fakeAsset(`as_m${i}`, 1080, 2340)),
  }

  for (const style of [...Object.keys(LAYOUT_STYLES), 'auto'] as (LayoutStyle | 'auto')[]) {
    it(`"${style}" keeps protected screenshots on-canvas, upright and unobstructed`, () => {
      for (const [width, height] of canvases) {
        for (const assets of Object.values(sets)) {
          const variants = generateLayouts({ width, height, items: assets.map((a) => ({ assetId: a.id, aspect: a.width / a.height })), style, variants: 3 })
          expect(variants).toHaveLength(3)
          for (const variant of variants) {
            const base = applyOperations(emptyProject(assets), [{ op: 'add_page', page: { id: 'p', width, height } }], limits).project
            const ops = variant.operations.map((op) => ({ ...op, pageId: 'p' }))
            const project = applyOperations(base, ops, limits).project // throws on policy violations
            const issues = validatePage(project, project.pages[0]!)
            const blocking = issues.filter((issue) => issue.severity === 'error')
            expect(blocking, `${style} ${width}x${height} v${variant.variant}: ${JSON.stringify(blocking)}`).toEqual([])
            const margin = Math.round(Math.min(width, height) * 0.06)
            for (const flat of flattenLayers(project.pages[0]!, assetLookup(project)).filter((f) => f.layer.type === 'device')) {
              expect(flat.bounds.x).toBeGreaterThanOrEqual(margin - 1)
              expect(flat.bounds.y).toBeGreaterThanOrEqual(margin - 1)
              expect(flat.bounds.x + flat.bounds.width).toBeLessThanOrEqual(width - margin + 1)
              expect(flat.bounds.y + flat.bounds.height).toBeLessThanOrEqual(height - margin + 1)
            }
          }
        }
      }
    })
  }

  it('produces visibly different variants', () => {
    const items = sets.phone2.map((a) => ({ assetId: a.id, aspect: a.width / a.height }))
    const [a, b] = generateLayouts({ width: 1080, height: 1920, items, style: 'duo', variants: 2 })
    expect(JSON.stringify(a!.operations)).not.toEqual(JSON.stringify(b!.operations))
  })

  it('tilts only with the rotation grant', () => {
    const items = sets.phone1.map((a) => ({ assetId: a.id, aspect: a.width / a.height }))
    const without = generateLayouts({ width: 1080, height: 1920, items, style: 'tilted', variants: 1 })[0]!
    const withGrant = generateLayouts({ width: 1080, height: 1920, items, style: 'tilted', variants: 1, grants: { rotation: true } })[0]!
    const rotation = (variant: typeof without) => (variant.operations.find((op) => (op['layer'] as { type?: string })?.type === 'device')!['layer'] as { rotation: number }).rotation
    expect(rotation(without)).toBe(0)
    expect(Math.abs(rotation(withGrant))).toBe(6)
    expect(without.requiredGrants).toContain('rotation')
  })

  it('uses brand colors and fonts only when a brand is given', () => {
    const items = sets.phone1.map((a) => ({ assetId: a.id, aspect: a.width / a.height }))
    const plain = JSON.stringify(generateLayouts({ width: 1080, height: 1920, items, style: 'centered', variants: 1 }))
    const branded = JSON.stringify(generateLayouts({ width: 1080, height: 1920, items, style: 'centered', variants: 1, brand: { colors: { background: '#101820', primary: '#f2aa4c', text: '#ffffff' }, fonts: { heading: 'Georgia, serif' } } }))
    expect(plain).not.toContain('#101820')
    expect(branded).toContain('#101820')
    expect(branded).toContain('Georgia')
  })
})

describe('html builder', () => {
  it('only references the private renderer origin and escapes text', () => {
    const project = applyOperations(emptyProject([fakeAsset('as_p1', 1080, 2340)]), [
      { op: 'add_page', page: { id: 'p', width: 500, height: 500 } },
      { op: 'add_layer', pageId: 'p', layer: { type: 'text', text: '<img src=x onerror=alert(1)> "quoted" </div>', x: 0, y: 0, width: 400, style: { fontFamily: 'Inter"; background:url(http://evil), sans-serif' } } },
      { op: 'add_layer', pageId: 'p', layer: { type: 'device', assetId: 'as_p1', x: 0, y: 0, width: 100, frameOptions: { addressText: '<script>x</script>' } } },
    ], limits).project
    const html = buildPageHtml(project.pages[0]!, project.assets, { mode: 'full' })
    const urls = [...html.matchAll(/(?:https?:)?\/\/[^\s"')]+/g)].map((match) => match[0])
    expect(urls.every((url) => url.startsWith(RENDER_ORIGIN))).toBe(true)
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('evil')
    expect(html).toContain("default-src 'none'")
  })

  it('hides protected pixels in layout mode', () => {
    const project = applyOperations(emptyProject([fakeAsset('as_p1', 1080, 2340)]), [
      { op: 'add_page', page: { id: 'p', width: 500, height: 500 } },
      { op: 'add_layer', pageId: 'p', layer: { type: 'image', assetId: 'as_p1', x: 0, y: 0, width: 100 } },
    ], limits).project
    expect(buildPageHtml(project.pages[0]!, project.assets, { mode: 'layout' })).not.toContain('/asset/as_p1')
    expect(buildPageHtml(project.pages[0]!, project.assets, { mode: 'full' })).toContain('/asset/as_p1')
  })
})
