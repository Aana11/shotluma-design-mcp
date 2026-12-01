import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())

describe('art directions end to end', () => {
  it('generates distinct candidates, then a consistent series that passes the export gate', async () => {
    const created = await service.createProject({ name: 'art', directory: path.join(tmpDir('art'), 'project'), width: 1080, height: 1920, visualSystem: { direction: 'preset', styles: ['tech'], status: 'confirmed' } })
    const dir = created.projectPath
    const pageId = created.pages[0]!.id
    const shots = (await service.importAssets({ project: dir, assets: ['phone-notes.png', 'phone-settings.png', 'phone-stats.png'].map((name) => ({ path: fixture(name), purpose: 'screenshot' as const })) })).assets.map((asset) => asset.id)
    await service.applyOperations({ project: dir, operations: [
      { op: 'add_layer', pageId, layer: { type: 'device', frame: 'phone', assetId: shots[0], x: 300, y: 600, width: 480 } },
      { op: 'add_layer', pageId, layer: { type: 'text', name: 'headline', text: 'Notes that\nfind you', x: 80, y: 120, width: 920, style: { fontSize: 96 } } },
    ] })

    const round = await service.generateCandidates({ project: dir, pageId })
    expect(round.candidates).toHaveLength(3)
    const ids = round.candidates.map((candidate) => candidate['pageId'] as string)
    const opened = await service.openProject({ project: dir })
    const metas = opened.pages.filter((page) => ids.includes(page.id)).map((page) => page.preview?.candidate)
    expect(new Set(metas.map((meta) => meta?.combo.artDirection)).size).toBe(3)
    expect(metas.every((meta) => meta?.sourcePageId === pageId && meta.status === 'proposed')).toBe(true)

    const validation = await service.validateDesign({ project: dir, pageIds: ids })
    expect(validation.issues.filter((issue) => issue.severity === 'error')).toEqual([])

    const series = await service.composeSeries({ project: dir, combo: { artDirection: 'continuous-story' }, pages: shots.map((assetId, index) => ({ assetIds: [assetId], text: { headline: ['Capture', 'Organise', 'Recall'][index]! } })), width: 1080, height: 1920 })
    const pages = series.pages.map((page) => page['pageId'] as string)
    expect(pages).toHaveLength(3)
    const seriesCheck = await service.validateDesign({ project: dir, pageIds: pages })
    expect(seriesCheck.issues.filter((issue) => issue.severity === 'error')).toEqual([])
    const inspected = await service.inspectDesign({ project: dir, measure: false })
    expect(inspected.visualSystem?.art?.artDirection).toBe('continuous-story')
    // The ribbon is one path sliced across pages: each page offsets it by its index.
    const ribbons = inspected.pages.filter((page) => pages.includes(page.page.id)).map((page) => (page.layers as { name?: string; x: number }[]).find((layer) => layer.name === 'story ribbon')!.x)
    expect(ribbons).toEqual([0, -1080, -2160])
  })
})
