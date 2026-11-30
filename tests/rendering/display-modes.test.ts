import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())

const pixel = async (file: string, x: number, y: number) => {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const o = (y * info.width + x) * 4
  return [data[o]!, data[o + 1]!, data[o + 2]!]
}

describe('screen display modes render and pass the fidelity gate', () => {
  let dir: string
  let pageId: string
  let assetId: string
  beforeAll(async () => {
    const created = await service.createProject({ name: 'modes', directory: path.join(tmpDir('modes'), 'project'), width: 1800, height: 1200 })
    dir = created.projectPath
    pageId = created.pages[0]!.id
    assetId = (await service.importAssets({ project: dir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!.id
    await service.applyOperations({
      project: dir,
      operations: [
        { op: 'set_asset_protection', assetId, grant: { effect: 'cornerRadius', authorization: 'User: "use real device rounded corners"' } },
        { op: 'set_background', pageId, background: { type: 'solid', color: '#ffffff' } },
        ...(['rectangle', 'preserve', 'rounded'] as const).map((screenDisplay, index) => ({
          op: 'add_layer', pageId,
          layer: { id: screenDisplay, type: 'device', frame: 'none', assetId, x: 100 + index * 560, y: 100, width: 480, frameOptions: { screenDisplay } },
        })),
      ],
    })
  })

  it('exports all three with intact protected pixels; only rounded cuts corners', async () => {
    const result = await service.exportDesign({ project: dir })
    const reports = result.checks.fidelity[pageId]!
    expect(reports).toHaveLength(3)
    for (const report of reports) expect(report.occlusion.pass).toBe(true)
    const png = result.files.find((file) => file.format === 'png')!.path
    // Top-left screenshot pixel: present in rectangle mode, the white canvas in rounded mode.
    const corner = (x: number) => pixel(png, x + 1, 101)
    expect(await corner(100)).not.toEqual([255, 255, 255])
    expect(await corner(100 + 2 * 560)).toEqual([255, 255, 255])
    const inspected = await service.inspectDesign({ project: dir, measure: false })
    const displays = (inspected.pages[0]!.layers as { id: string; asset?: { screenDisplay?: string; screenCornerRadius?: number } }[])
      .map((layer) => [layer.id, layer.asset?.screenDisplay, (layer.asset?.screenCornerRadius ?? 0) > 0])
    expect(displays).toEqual([['rectangle', 'rectangle', false], ['preserve', 'preserve', false], ['rounded', 'rounded', true]])
  })
})

describe('direction previews', () => {
  it('render to a comparison sheet and are skipped by export unless named', async () => {
    const created = await service.createProject({ name: 'previews', directory: path.join(tmpDir('previews'), 'project'), width: 540, height: 960 })
    const dir = created.projectPath
    const base = created.pages[0]!.id
    const assetId = (await service.importAssets({ project: dir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!.id
    await service.applyOperations({
      project: dir,
      operations: [
        { op: 'update_page', pageId: base, preview: { direction: 'minimal', label: 'Minimal' } },
        { op: 'add_layer', pageId: base, layer: { id: 'dev', type: 'device', frame: 'phone', assetId, x: 120, y: 200, width: 300 } },
        { op: 'duplicate_page', pageId: base, newPageId: 'bold', preview: { direction: 'bold', label: 'Bold' } },
        { op: 'set_background', pageId: 'bold', background: { type: 'solid', color: '#ff3b30' } },
      ],
    })
    const preview = await service.renderPreview({ project: dir, comparisonSheet: true })
    const sheet = preview.result.comparisonSheet!
    expect(fs.existsSync(sheet.file)).toBe(true)
    expect(sheet.pages).toEqual([base, 'bold'])
    expect(sheet.width).toBeGreaterThan(sheet.height)

    await expect(service.exportDesign({ project: dir })).rejects.toThrow(/direction preview/)
    await service.applyOperations({ project: dir, operations: [{ op: 'update_page', pageId: 'bold', preview: null }] })
    const exported = await service.exportDesign({ project: dir })
    expect(exported.files.filter((file) => file.format === 'png').map((file) => file.pageId)).toEqual(['bold'])
    expect(exported.skippedPreviewPages).toEqual([base])
  })
})
