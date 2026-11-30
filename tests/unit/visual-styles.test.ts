import { describe, expect, it } from 'vitest'
import { CORNER_INSET, DEFAULT_CORNER_RATIO, REAL_DISPLAY_RATIO, SCREEN_DISPLAYS, deviceGeometry, deviceWidthForHeight } from '../../src/engine/geometry.js'
import { applyOperations } from '../../src/engine/operations.js'
import { DEVICE_FRAMES, VISUAL_STYLE_IDS, type VisualSystem } from '../../src/engine/schema.js'
import { generateLayouts } from '../../src/layout/layouts.js'
import { buildPageHtml } from '../../src/renderer/html.js'
import { listVisualStyles, VISUAL_STYLES } from '../../src/style/visual-styles.js'
import { validatePage } from '../../src/validation/validate.js'
import { emptyProject, fakeAsset, limits } from '../helpers.js'

const ASPECTS = [1080 / 2340, 1179 / 2556, 2048 / 1536, 1536 / 2048, 1920 / 1200, 1]

describe('visual style library', () => {
  it('offers the seven generic styles with every guidance section filled', () => {
    expect(Object.keys(VISUAL_STYLES).sort()).toEqual([...VISUAL_STYLE_IDS].sort())
    for (const style of Object.values(VISUAL_STYLES)) {
      for (const key of ['goodFor', 'signals', 'traits', 'color', 'typography', 'composition', 'background', 'decoration', 'devices', 'avoid'] as const) {
        expect(style[key].length, `${style.id}.${key}`).toBeGreaterThan(0)
      }
      expect(style.parameters.headlineWeight[0]).toBeLessThanOrEqual(style.parameters.headlineWeight[1])
      for (const display of style.parameters.screenDisplay) expect(SCREEN_DISPLAYS).toContain(display)
      for (const other of style.mixesWith) expect(VISUAL_STYLE_IDS).toContain(other)
    }
  })

  it('is brand-neutral guidance: no fixed hex colors or product presets', () => {
    const text = JSON.stringify(listVisualStyles())
    expect(text).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(text).not.toMatch(/番迹/)
  })

  it('returns auto/custom/reference entry points and the workflow; summary mode is compact', () => {
    const full = listVisualStyles()
    expect(Object.keys(full.directions)).toEqual(['auto', 'custom', 'reference'])
    expect(full.workflow.length).toBeGreaterThanOrEqual(5)
    const summary = listVisualStyles({ ids: ['minimal', 'bold'], detail: 'summary' })
    expect(summary.styles.map((style) => style.id)).toEqual(['minimal', 'bold'])
    expect(JSON.stringify(summary).length).toBeLessThan(JSON.stringify(full).length / 2)
  })
})

const system: Record<string, unknown> = {
  direction: 'preset',
  styles: ['premium', 'editorial'],
  name: 'Quiet premium',
  status: 'confirmed',
  confirmation: 'User: "go with 2 + 3"',
  palette: { background: '#101114', text: '#f4f1ea', mutedText: '#b9b4aa', accent: '#c9a46a' },
  typography: { heading: { fontFamily: 'Georgia, serif', fontWeight: 500, letterSpacing: -0.02 }, body: { fontFamily: 'Arial, sans-serif', fontWeight: 400 } },
  device: { frame: 'phone', color: '#202024', screenDisplay: 'rounded' },
  decoration: { density: 'low' },
  rules: ['One accent word per page at most'],
}

describe('project visual system', () => {
  it('is saved, patched and cleared with set_visual_system and audited', () => {
    let project = applyOperations(emptyProject(), [{ op: 'set_visual_system', visualSystem: system }], limits).project
    expect(project.visualSystem?.styles).toEqual(['premium', 'editorial'])
    expect(project.visualSystem?.updatedAt).toBeTruthy()
    expect(project.audit.at(-1)?.action).toBe('set_visual_system')
    project = applyOperations(project, [{ op: 'set_visual_system', patch: { palette: { accent: '#8fb3ff' }, device: { screenDisplay: 'preserve' } } }], limits).project
    expect(project.visualSystem?.palette['accent']).toBe('#8fb3ff')
    expect(project.visualSystem?.palette['text']).toBe('#f4f1ea')
    expect(project.visualSystem?.device?.frame).toBe('phone')
    expect(project.visualSystem?.device?.screenDisplay).toBe('preserve')
    project = applyOperations(project, [{ op: 'set_visual_system', visualSystem: null }], limits).project
    expect(project.visualSystem).toBeNull()
  })

  it('rejects invalid systems and unknown styles atomically', () => {
    expect(() => applyOperations(emptyProject(), [{ op: 'set_visual_system', visualSystem: { ...system, styles: ['fanji'] } }], limits)).toThrow(/visualSystem/)
    expect(() => applyOperations(emptyProject(), [{ op: 'set_visual_system', patch: { name: 'x' } }], limits)).toThrow(/no visual system/)
    expect(() => applyOperations(emptyProject(), [{ op: 'set_visual_system', visualSystem: { ...system, reference: { notes: 'x', assetIds: ['as_missing'] } } }], limits)).toThrow(/not an imported asset/)
  })

  it('marks, copies and promotes preview pages', () => {
    let project = applyOperations(emptyProject(), [
      { op: 'add_page', page: { id: 'a', width: 400, height: 800, preview: { direction: 'minimal', label: 'A · Minimal' } } },
      { op: 'duplicate_page', pageId: 'a', newPageId: 'b', preview: { direction: 'bold', label: 'B · Bold' } },
    ], limits).project
    expect(project.pages.map((page) => page.preview?.direction)).toEqual(['minimal', 'bold'])
    project = applyOperations(project, [{ op: 'update_page', pageId: 'b', preview: null }], limits).project
    expect(project.pages[1]!.preview).toBeUndefined()
  })
})

describe('screen display modes', () => {
  it('keep the screenshot aspect and invert height → width in every mode and frame', () => {
    for (const screenDisplay of SCREEN_DISPLAYS) {
      for (const frame of DEVICE_FRAMES) {
        for (const aspect of ASPECTS) {
          const g = deviceGeometry(frame, 777, aspect, { screenDisplay })
          expect(g.screen.width / g.screen.height).toBeCloseTo(aspect, 9)
          expect(g.screenDisplay).toBe(screenDisplay)
          const width = deviceWidthForHeight(frame, 1500, aspect, { screenDisplay })
          expect(deviceGeometry(frame, width, aspect, { screenDisplay }).height).toBeCloseTo(1500, 6)
        }
      }
    }
  })

  it('rectangle: square display filled edge to edge, nothing cut, display corners inside the body', () => {
    for (const frame of ['phone', 'tablet', 'thin', 'laptop', 'none'] as const) {
      const g = deviceGeometry(frame, 600, 0.46, { screenDisplay: 'rectangle' })
      expect(g.cornerMode).toBe('square')
      expect(g.contentRadius).toBe(0)
      expect(g.displayRadius).toBe(0)
      expect(g.screen).toEqual(g.display)
      const side = g.display.x - g.body.x
      expect(g.bodyRadius).toBeLessThanOrEqual(side / CORNER_INSET + 1e-9)
    }
  })

  it('rounded: real device radius on the screenshot itself, concentric body that contains it', () => {
    const g = deviceGeometry('phone', 600, 0.46, { screenDisplay: 'rounded' })
    expect(g.cornerMode).toBe('clip')
    expect(g.capped).toBe(false)
    expect(g.screen).toEqual(g.display)
    expect(g.contentRadius).toBeCloseTo(REAL_DISPLAY_RATIO.phone * g.screen.width, 6)
    const side = g.display.x - g.body.x
    expect(g.bodyRadius).toBeCloseTo(g.contentRadius + side, 6)
    expect(g.bodyRadius).toBeLessThanOrEqual(g.contentRadius + side / CORNER_INSET + 1e-9)
    // Phone-shaped screenshots get phone corners even without a frame.
    expect(deviceGeometry('none', 600, 0.46, { screenDisplay: 'rounded' }).contentRadius).toBeCloseTo(REAL_DISPLAY_RATIO.phone * 600, 6)
    // Laptop lids round only the top corners; browser windows only the bottom ones.
    expect(deviceGeometry('laptop', 1200, 1.6, { screenDisplay: 'rounded' }).contentCorners.slice(2)).toEqual([0, 0])
    expect(deviceGeometry('browser', 1200, 1.6, { screenDisplay: 'rounded' }).contentCorners.slice(0, 2)).toEqual([0, 0])
  })

  it('rounded is capped on protected screenshots without the grant, and reports it', () => {
    const capped = deviceGeometry('phone', 600, 0.46, { screenDisplay: 'rounded' }, { clipCapRatio: DEFAULT_CORNER_RATIO })
    expect(capped.capped).toBe(true)
    expect(capped.contentRadius).toBeCloseTo(DEFAULT_CORNER_RATIO * capped.screen.width, 6)
    expect(capped.requestedContentRadius).toBeCloseTo(REAL_DISPLAY_RATIO.phone * capped.screen.width, 6)
    const side = capped.display.x - capped.body.x
    expect(capped.bodyRadius).toBeLessThanOrEqual(capped.contentRadius + side / CORNER_INSET + 1e-9)
  })

  it('leaves the 0.2 defaults (auto/inset and legacy clip) unchanged', () => {
    const inset = deviceGeometry('phone', 600, 0.46)
    expect(inset.screenDisplay).toBe('preserve')
    expect(inset.displayRadius).toBeCloseTo(0.115 * 600 - 0.02 * 600, 9)
    const clip = deviceGeometry('phone', 600, 0.46, { screenCorners: 'clip' })
    expect(clip.contentRadius).toBeCloseTo(0.115 * 600 - 0.02 * 600, 9)
    expect(clip.screenDisplay).toBe('rounded')
    expect(deviceGeometry('phone', 600, 0.46, { screenCorners: 'clip', screenDisplay: 'preserve' }).cornerMode).toBe('inset')
  })

  it('validation warns when rounded is capped, not once the cornerRadius grant exists', () => {
    const page = (grant: boolean) => {
      const asset = fakeAsset('as_s', 1080, 2340)
      if (grant) asset.protection.grants.cornerRadius = { authorization: 'User: "real device corners"', grantedAt: '' }
      const project = applyOperations(emptyProject([asset]), [
        { op: 'add_page', page: { id: 'p', width: 1080, height: 1920 } },
        { op: 'add_layer', pageId: 'p', layer: { id: 'd', type: 'device', frame: 'phone', assetId: 'as_s', x: 240, y: 200, width: 600, frameOptions: { screenDisplay: 'rounded' } } },
      ], limits).project
      return { project, issues: validatePage(project, project.pages[0]!) }
    }
    expect(page(false).issues.map((issue) => issue.code)).toContain('ROUNDED_DISPLAY_CAPPED')
    const granted = page(true)
    expect(granted.issues.map((issue) => issue.code)).not.toContain('ROUNDED_DISPLAY_CAPPED')
    const html = buildPageHtml(granted.project.pages[0]!, granted.project.assets, { mode: 'full' })
    expect(html).toMatch(/class="clipin" style="border-radius:\d+(\.\d+)?px"/)
  })
})

describe('layouts with a saved visual system', () => {
  const items = [{ assetId: 'as_s', aspect: 1080 / 2340 }]

  it('takes colors, fonts and device treatment from it without moving anything', () => {
    const vs = applyOperations(emptyProject(), [{ op: 'set_visual_system', visualSystem: { ...system, device: { frame: 'phone', color: '#202024' } } }], limits).project.visualSystem as VisualSystem
    const plain = generateLayouts({ width: 1080, height: 1920, items, style: 'centered', variants: 1 })[0]!
    const styled = generateLayouts({ width: 1080, height: 1920, items, style: 'centered', variants: 1, visualSystem: vs })[0]!
    const background = styled.operations.find((op) => op['op'] === 'set_background')!['background'] as Record<string, unknown>
    expect(background).toMatchObject({ type: 'solid', color: '#101114' })
    const layers = (ops: Record<string, unknown>[]) => ops.filter((op) => op['op'] === 'add_layer').map((op) => op['layer'] as Record<string, unknown>)
    const headline = layers(styled.operations).find((layer) => layer['name'] === 'headline')!
    expect((headline['style'] as Record<string, unknown>)['fontFamily']).toBe('Georgia, serif')
    expect((headline['style'] as Record<string, unknown>)['color']).toBe('#f4f1ea')
    const device = layers(styled.operations).find((layer) => layer['type'] === 'device')!
    expect((device['frameOptions'] as Record<string, unknown>)['color']).toBe('#202024')
    // Composition is unchanged: same boxes for every geometric layer.
    const boxes = (ops: Record<string, unknown>[]) => layers(ops).filter((layer) => layer['type'] !== 'shape').map((layer) => [layer['x'], layer['y'], layer['width']])
    expect(boxes(styled.operations)).toEqual(boxes(plain.operations))
  })

  it('sizes devices for the chosen screen display', () => {
    const vs = applyOperations(emptyProject(), [{ op: 'set_visual_system', visualSystem: system }], limits).project.visualSystem as VisualSystem
    const styled = generateLayouts({ width: 1080, height: 1920, items, style: 'centered', variants: 1, visualSystem: vs })[0]!
    const device = styled.operations.map((op) => op['layer'] as Record<string, unknown> | undefined).find((layer) => layer?.['type'] === 'device')!
    expect((device['frameOptions'] as Record<string, unknown>)['screenDisplay']).toBe('rounded')
    const g = deviceGeometry('phone', device['width'] as number, items[0]!.aspect, { screenDisplay: 'rounded' })
    expect(device['y'] as number + g.height).toBeLessThanOrEqual(1920)
  })
})
