import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sha256 } from '../../src/assets/inspect.js'
import { DesignError } from '../../src/errors.js'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())

type Ctx = { dir: string; pageId: string; ids: Record<string, string> }

async function setup(label: string, width: number, height: number, assets: [string, string, 'screenshot' | 'logo' | 'image'][]): Promise<Ctx> {
  const created = await service.createProject({ name: label, directory: path.join(tmpDir(label), 'project'), width, height })
  const imported = assets.length > 0 ? (await service.importAssets({ project: created.projectPath, assets: assets.map(([, file, purpose]) => ({ path: fixture(file), purpose })) })).assets : []
  const ids = Object.fromEntries(assets.map(([key], index) => [key, imported[index]!.id]))
  return { dir: created.projectPath, pageId: created.pages[0]!.id, ids }
}

const raw = async (input: Buffer | string) => {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

async function exportOne(ctx: Ctx, extra: Record<string, unknown> = {}) {
  const result = await service.exportDesign({ project: ctx.dir, ...extra })
  return result
}

describe('pixel fidelity of protected screenshots', () => {
  let ctx: Ctx
  beforeAll(async () => {
    ctx = await setup('exact', 900, 700, [['tiny', 'tiny-pattern.png', 'screenshot'], ['notes', 'phone-notes.png', 'screenshot']])
    await service.applyOperations({
      project: ctx.dir,
      operations: [
        { op: 'set_background', pageId: ctx.pageId, background: { type: 'gradient', gradient: { type: 'linear', angle: 135, stops: [{ color: '#0f172a', at: 0 }, { color: '#7c3aed', at: 1 }] } } },
        { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'exact', type: 'image', assetId: ctx.ids['tiny'], x: 40, y: 50, width: 400 } },
        { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'half', type: 'image', assetId: ctx.ids['tiny'], x: 480, y: 50, width: 200 } },
        { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'scaled', type: 'image', assetId: ctx.ids['notes'], x: 480, y: 220, width: 216 } },
        { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'label', type: 'text', text: '1:1 像素 ピクセル pixels', x: 40, y: 400, width: 400, style: { fontSize: 28, color: '#ffffff' } } },
      ],
    })
  })

  it('reproduces a 1:1, integer-positioned screenshot exactly', async () => {
    const result = await exportOne(ctx)
    const png = result.files.find((file) => file.format === 'png')!
    expect([png.width, png.height]).toEqual([900, 700])
    const out = await raw(png.path)
    const src = await raw(fixture('tiny-pattern.png'))
    let mismatched = 0
    for (let y = 0; y < src.height; y += 1) {
      for (let x = 0; x < src.width; x += 1) {
        const o = ((50 + y) * out.width + (40 + x)) * 4
        const s = (y * src.width + x) * 4
        if (out.data[o] !== src.data[s] || out.data[o + 1] !== src.data[s + 1] || out.data[o + 2] !== src.data[s + 2]) mismatched += 1
      }
    }
    expect(mismatched).toBe(0)
    const exact = result.checks.fidelity[ctx.pageId]!.find((report) => report.layerId === 'exact')!
    expect(exact.source).toMatchObject({ mode: 'exact', mismatchedPixels: 0, pass: true })
    expect(exact.occlusion.pass).toBe(true)
  })

  it('matches uniform downscales within resampling tolerance (not claimed identical)', async () => {
    const result = await exportOne(ctx)
    const reports = result.checks.fidelity[ctx.pageId]!
    const half = reports.find((report) => report.layerId === 'half')!
    const scaled = reports.find((report) => report.layerId === 'scaled')!
    expect(half.source.mode).toBe('resampled')
    expect(scaled.source.mode).toBe('resampled')
    for (const report of [half, scaled]) {
      if (report.source.mode !== 'resampled') throw new Error('unreachable')
      expect(report.source.psnr).toBeGreaterThan(25)
      expect(report.occlusion.mismatchedPixels).toBe(0)
    }
    // aspect ratio preserved exactly: 216 / 1080 * 2340 = 468
    const inspected = await service.inspectDesign({ project: ctx.dir, measure: true })
    const layer = inspected.pages[0]!.layers.find((item) => item['id'] === 'scaled')!
    expect(layer['bounds']).toMatchObject({ width: 216, height: 468 })
  })

  it('never re-encodes assets: project copies and served bytes keep the original hash', async () => {
    const opened = await service.openProject({ project: ctx.dir })
    for (const asset of opened.assets) {
      expect(asset.integrity?.sha256Match).toBe(true)
      expect(sha256(fs.readFileSync(path.join(ctx.dir, asset.file)))).toBe(asset.sha256)
    }
    expect(opened.assets.find((asset) => asset.id === ctx.ids['tiny'])!.sha256).toBe(sha256(fs.readFileSync(fixture('tiny-pattern.png'))))
  })
})

describe('protection gates at render/export', () => {
  it('blocks export when text covers a screenshot, and allows it with an occlusion grant', async () => {
    const ctx = await setup('occlude', 1080, 1920, [['shot', 'phone-notes.png', 'screenshot']])
    await service.applyOperations({ project: ctx.dir, operations: [
      { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'dev', type: 'device', assetId: ctx.ids['shot'], x: 240, y: 300, width: 600 } },
      { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'over', type: 'text', text: 'Covering text', x: 250, y: 600, width: 500, style: { fontSize: 60, color: '#ff0000' } } },
    ] })
    const validation = await service.validateDesign({ project: ctx.dir })
    expect(validation.exportReady).toBe(false)
    expect(validation.issues.map((issue) => issue.code)).toContain('PROTECTED_OCCLUDED')
    expect(validation.fidelity[ctx.pageId]![0]!.occlusion.mismatchedPixels).toBeGreaterThan(0)
    await expect(service.exportDesign({ project: ctx.dir })).rejects.toMatchObject({ code: 'EXPORT_BLOCKED' })
    await service.applyOperations({ project: ctx.dir, operations: [{ op: 'set_asset_protection', assetId: ctx.ids['shot'], grant: { effect: 'occlusion', authorization: 'User asked for the headline to overlap the phone.' } }] })
    const exported = await service.exportDesign({ project: ctx.dir })
    expect(exported.files[0]).toMatchObject({ width: 1080, height: 1920 })
  })

  it('catches a shadow cast onto a screenshot (pixel evidence beyond boxes)', async () => {
    const ctx = await setup('shadow', 800, 800, [['shot', 'tiny-pattern.png', 'screenshot']])
    await service.applyOperations({ project: ctx.dir, operations: [
      { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'img', type: 'image', assetId: ctx.ids['shot'], x: 200, y: 300, width: 400 } },
      { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'card', type: 'shape', shape: 'rect', x: 200, y: 100, width: 400, height: 190, fill: '#ffffff', shadow: { x: 0, y: 40, blur: 60, color: 'rgba(0,0,0,0.6)' } } },
    ] })
    const validation = await service.validateDesign({ project: ctx.dir })
    expect(validation.issues.map((issue) => issue.code)).toContain('PROTECTED_PIXELS_ALTERED')
  })

  it('blocks a screenshot cut by the canvas edge', async () => {
    const ctx = await setup('crop', 1080, 1350, [['shot', 'phone-notes.png', 'screenshot']])
    await service.applyOperations({ project: ctx.dir, operations: [{ op: 'add_layer', pageId: ctx.pageId, layer: { id: 'dev', type: 'device', assetId: ctx.ids['shot'], x: 200, y: 400, width: 600 } }] })
    const validation = await service.validateDesign({ project: ctx.dir })
    expect(validation.issues.find((issue) => issue.code === 'PROTECTED_CROPPED_BY_CANVAS')?.severity).toBe('error')
  })

  it('refuses to render an asset modified after import', async () => {
    const ctx = await setup('modified', 600, 600, [['shot', 'tiny-pattern.png', 'screenshot']])
    await service.applyOperations({ project: ctx.dir, operations: [{ op: 'add_layer', pageId: ctx.pageId, layer: { type: 'image', assetId: ctx.ids['shot'], x: 0, y: 0, width: 400 } }] })
    const opened = await service.openProject({ project: ctx.dir })
    const file = path.join(ctx.dir, opened.assets[0]!.file)
    const bytes = fs.readFileSync(file)
    bytes[bytes.length - 20] = (bytes[bytes.length - 20]! + 1) % 256
    fs.writeFileSync(file, bytes)
    await expect(service.renderPreview({ project: ctx.dir })).rejects.toBeInstanceOf(DesignError)
    const validation = await service.validateDesign({ project: ctx.dir })
    expect(validation.issues.map((issue) => issue.code)).toContain('ASSET_MODIFIED')
    await expect(service.exportDesign({ project: ctx.dir })).rejects.toMatchObject({ code: 'EXPORT_BLOCKED' })
  })

  it('layout previews never contain protected pixels', async () => {
    const ctx = await setup('layoutmode', 600, 400, [['shot', 'tiny-pattern.png', 'screenshot']])
    await service.applyOperations({ project: ctx.dir, operations: [{ op: 'add_layer', pageId: ctx.pageId, layer: { type: 'image', assetId: ctx.ids['shot'], x: 100, y: 50, width: 400 } }] })
    const preview = await service.renderPreview({ project: ctx.dir, mode: 'layout', returnImage: 'layout' })
    expect(preview.images).toHaveLength(1)
    const out = await raw(preview.result.previews[0]!.file)
    const src = await raw(fixture('tiny-pattern.png'))
    let same = 0
    for (let y = 0; y < 300; y += 1) for (let x = 0; x < 400; x += 1) {
      const o = ((50 + y) * out.width + 100 + x) * 4
      const s = (y * 400 + x) * 4
      if (out.data[o] === src.data[s] && out.data[o + 1] === src.data[s + 1] && out.data[o + 2] === src.data[s + 2]) same += 1
    }
    expect(same / 120000).toBeLessThan(0.2)
    await expect(service.renderPreview({ project: ctx.dir, returnImage: 'full' })).rejects.toMatchObject({ code: 'CONSENT_REQUIRED' })
    const full = await service.renderPreview({ project: ctx.dir, returnImage: 'full', userConsent: 'User said: yes, show me the full preview' })
    expect(full.images[0]!.kind).toBe('full')
    expect((await service.openProject({ project: ctx.dir })).revision).toBeGreaterThan(0)
  })
})

describe('canvas sizes, text and fonts', () => {
  it('exports PNGs of exactly the requested size for standard and non-standard canvases', async () => {
    const sizes = [[1080, 1920], [1080, 1350], [1290, 2796], [1920, 1080], [1920, 1280], [777, 1333], [3000, 1000]] as const
    const created = await service.createProject({ name: 'Sizes', directory: path.join(tmpDir('sizes'), 'p'), pages: sizes.map(([width, height]) => ({ width, height, name: `${width}x${height}` })) })
    const imported = await service.importAssets({ project: created.projectPath, assets: [{ path: fixture('phone-stats.png'), purpose: 'screenshot' }] })
    const pages = (await service.openProject({ project: created.projectPath })).pages
    for (const page of pages) {
      await service.generateLayout({ project: created.projectPath, pageId: page.id, assetIds: [imported.assets[0]!.id], text: { headline: 'Focus on\nwhat matters', subheadline: '专注重要的事 · 大切なことに集中' }, apply: { variant: 1, mode: 'replace' } })
    }
    const result = await service.exportDesign({ project: created.projectPath, formats: ['png', 'zip'] })
    const pngs = result.files.filter((file) => file.format === 'png')
    expect(pngs.map((file) => [file.width, file.height])).toEqual(sizes.map(([w, h]) => [w, h]))
    for (const file of pngs) {
      const meta = await sharp(file.path).metadata()
      expect([meta.width, meta.height, meta.format]).toEqual([file.width, file.height, 'png'])
    }
    expect(result.files.some((file) => file.format === 'zip' && file.bytes > 0)).toBe(true)
  })

  it('measures text, detects overflow and reports missing fonts', async () => {
    const ctx = await setup('text', 1080, 1080, [])
    await service.applyOperations({ project: ctx.dir, operations: [
      { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'multi', type: 'text', text: '中文标题 English 日本語のテキスト 12345', x: 80, y: 80, width: 600, style: { fontFamily: 'Segoe UI, "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif', fontSize: 64, fontWeight: 700 } } },
      { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'tight', type: 'text', text: 'This text is far too long for its fixed box and must overflow', x: 80, y: 500, width: 300, height: 60, style: { fontSize: 40 } } },
      { op: 'add_layer', pageId: ctx.pageId, layer: { id: 'nofont', type: 'text', text: 'Missing font', x: 80, y: 800, width: 600, style: { fontFamily: 'Definitely Not Installed Font', fontSize: 40 } } },
    ] })
    const inspected = await service.inspectDesign({ project: ctx.dir })
    const page = inspected.pages[0]!
    const multi = page.layers.find((layer) => layer['id'] === 'multi')!
    expect((multi['textMeasure'] as { lines: number }).lines).toBeGreaterThanOrEqual(2)
    expect(multi['measured']).toBe(true)
    const codes = page.issues.map((issue) => `${issue.code}:${issue.layerId}`)
    expect(codes).toContain('TEXT_OVERFLOW:tight')
    expect(codes).toContain('FONT_MISSING:nofont')
    expect(codes.some((entry) => entry.endsWith(':multi') && entry.startsWith('FONT_MISSING')), `fonts reported for "multi": ${JSON.stringify(multi['font'])}`).toBe(false)
    expect((multi['font'] as { status: string }).status).not.toBe('missing')
  })

  it('loads an imported font file and confirms it rendered', async () => {
    const fontPath = ['C:/Windows/Fonts/arial.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find((file) => fs.existsSync(file))
    if (!fontPath) return
    const dir = tmpDir('font')
    const local = path.join(dir, 'BrandSans.ttf')
    fs.copyFileSync(fontPath, local)
    const svc = makeService(dir)
    try {
      const created = await svc.createProject({ name: 'Font', directory: path.join(dir, 'p'), width: 600, height: 200 })
      await svc.importAssets({ project: created.projectPath, assets: [{ path: local, purpose: 'font', fontFamily: 'Brand Sans' }] })
      await svc.applyOperations({ project: created.projectPath, operations: [{ op: 'add_layer', pageId: created.pages[0]!.id, layer: { id: 't', type: 'text', text: 'Imported font', x: 20, y: 20, width: 560, style: { fontFamily: 'Brand Sans', fontSize: 48 } } }] })
      const preview = await svc.renderPreview({ project: created.projectPath })
      const font = preview.result.previews[0]!.fonts.find((item) => item.layerId === 't')!
      expect(font.status).toBe('ok')
      expect(font.used.some((entry) => entry.custom)).toBe(true)
    } finally {
      await svc.close()
    }
  })
})
