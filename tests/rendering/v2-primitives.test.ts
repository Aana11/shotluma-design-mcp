import path from 'node:path'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())

describe('v2 render primitives next to a protected screenshot', () => {
  it('render, keep protected pixels intact, and catch a glow that bleeds onto the screenshot', async () => {
    const created = await service.createProject({ name: 'v2', directory: path.join(tmpDir('v2-render'), 'project'), width: 1200, height: 1600 })
    const dir = created.projectPath
    const pageId = created.pages[0]!.id
    const assetId = (await service.importAssets({ project: dir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!.id
    await service.applyOperations({
      project: dir,
      operations: [
        { op: 'set_background', pageId, background: { type: 'gradient', gradient: { type: 'radial', cx: 0.5, cy: 0.35, stops: [{ color: '#1d1f3a', at: 0 }, { color: '#07070c', at: 1 }] }, pattern: { kind: 'grain', color: 'rgba(255,255,255,0.10)', size: 4 } } },
        { op: 'add_layer', pageId, layer: { id: 'glow', type: 'shape', shape: 'ellipse', x: 250, y: 250, width: 700, height: 700, fill: { type: 'conic', stops: [{ color: '#5b8cff', at: 0 }, { color: '#c86bff', at: 0.5 }, { color: '#5b8cff', at: 1 }] }, blur: 90, blendMode: 'screen', opacity: 0.7 } },
        { op: 'add_layer', pageId, layer: { id: 'beam', type: 'path', x: 300, y: 0, width: 600, height: 900, d: 'M40 0L60 0L100 100L0 100Z', fill: { type: 'linear', angle: 180, stops: [{ color: 'rgba(255,255,255,0.35)', at: 0 }, { color: 'rgba(255,255,255,0)', at: 1 }] }, blur: 20 } },
        { op: 'add_layer', pageId, layer: { id: 'plinth', type: 'shape', shape: 'ellipse', x: 330, y: 1380, width: 540, height: 70, fill: 'rgba(0,0,0,0.6)', blur: 18 } },
        { op: 'add_layer', pageId, layer: { id: 'dev', type: 'device', frame: 'phone', assetId, x: 420, y: 300, width: 360, shadows: [{ x: 0, y: 40, blur: 80, spread: 0, color: 'rgba(0,0,0,0.5)' }] } },
        { op: 'add_layer', pageId, layer: { id: 'title', type: 'text', x: 80, y: 80, width: 300, text: 'Quiet\npower', style: { fontSize: 72, fontWeight: 800, color: '#ffffff', fill: { type: 'linear', angle: 180, stops: [{ color: '#ffffff', at: 0 }, { color: '#9aa4ff', at: 1 }] } } } },
        { op: 'add_layer', pageId, layer: { id: 'glass', type: 'shape', shape: 'rect', x: 820, y: 1100, width: 300, height: 160, cornerRadius: 28, fill: 'rgba(255,255,255,0.10)', backdropBlur: 20, stroke: { width: 1.5, color: 'rgba(255,255,255,0.25)' } } },
      ],
    })
    const validation = await service.validateDesign({ project: dir })
    expect(validation.issues.filter((issue) => issue.severity === 'error')).toEqual([])
    const report = validation.fidelity[pageId]![0]!
    expect(report.occlusion.pass).toBe(true)

    const exported = await service.exportDesign({ project: dir })
    const png = exported.files.find((file) => file.format === 'png')!.path
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true })
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)]
    // The glow lights up the dark background near it.
    const lit = at(300, 400)
    expect(lit[0]! + lit[1]! + lit[2]!).toBeGreaterThan(3 * 0x22)

    // A blurred glow placed over the screenshot is caught by the pixel check.
    await service.applyOperations({ project: dir, operations: [{ op: 'update_layer', pageId, layerId: 'glow', patch: { x: 380, y: 700, width: 300, height: 300 } }, { op: 'reorder_layer', pageId, layerId: 'glow', position: 'front' }] })
    const bad = await service.validateDesign({ project: dir })
    expect(bad.exportReady).toBe(false)
    expect(bad.issues.map((issue) => issue.code)).toContain('PROTECTED_OCCLUDED')
  })
})
