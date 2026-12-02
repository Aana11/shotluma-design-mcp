import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { compareDeviceStructures } from '../../src/art/candidates.js'
import { DEVICE_LAYOUT_IDS, type DeviceLayoutId } from '../../src/engine/schema.js'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())
const fixtures = ['phone-notes.png', 'phone-stats.png', 'phone-settings.png', 'tablet-library.png', 'desktop-goals.png', 'phone-stats.jpg']
const copy = { headline: 'Keep your day in focus', subheadline: 'Notes, activity and settings at a glance.' }

async function setup(width: number, height: number, count: number) {
  const dir = path.join(tmpDir('multi-device'), 'project')
  const project = await service.createProject({ name: 'Device design', directory: dir, width, height })
  const imported = await service.importAssets({ project: dir, assets: fixtures.slice(0, count).map((name) => ({ path: fixture(name), purpose: 'screenshot' })) })
  return { dir, source: project.pages[0]!.id, ids: imported.assets.map((asset) => asset.id) }
}

const blockingCopy = (code: string) => /^TEXT_(OFF_CANVAS|OVERFLOW|OVERLAP)/.test(code)

describe('multi-device real rendering', () => {
  it('renders eight pairwise distinct structures with the same three shots and copy', async () => {
    const { dir, source, ids } = await setup(1080, 1920, 3)
    const candidates = []
    for (const id of DEVICE_LAYOUT_IDS.slice(0, 8)) {
      const round = await service.generateCandidates({ project: dir, pageId: source, text: copy, combos: [{ artDirection: 'typography-driven', visualStyles: ['editorial'], deviceLayout: { id } }] })
      candidates.push(round.candidates[0]!)
    }
    const pageIds = candidates.map((item) => item.pageId)
    for (const [i, candidate] of candidates.entries()) {
      for (const other of candidates.slice(i + 1)) {
        expect(compareDeviceStructures(candidate.design.deviceStructure, other.design.deviceStructure).distinct,
          candidate.deviceLayout!.requested + ' and ' + other.deviceLayout!.requested).toBe(true)
      }
    }
    const report = await service.validateDesign({ project: dir, pageIds })
    expect(report.exportReady).toBe(true)
    expect(report.issues.filter((item) => blockingCopy(item.code))).toEqual([])
    for (const [pageId, screens] of Object.entries(report.screenPresentation)) {
      expect(screens.map((screen) => screen.assetId).sort(), pageId).toEqual([...ids].sort())
      for (const shot of screens) {
        expect(shot).toMatchObject({
          protected: true, integrity: { sha256Match: true }, pixelCheck: { coveredPixels: 0, pass: true },
          alterations: { rotationDeg: 0, perspective: false, crop: false, covered: 'no' },
        })
      }
    }
  })

  it.each([
    [1080, 1920, 1, 'feature-closeup'],
    [1440, 1920, 2, 'staggered'],
    [1440, 1920, 3, 'floating-depth'],
    [1080, 1920, 4, 'asymmetric'],
    [1200, 1200, 5, 'freeform'],
    [1920, 1080, 5, 'diagonal-flow'],
    [1920, 1080, 6, 'center-hero'],
  ] as const)('fits %i × %i with %i screens (%s) and their original aspect ratios', async (width, height, count, id) => {
    const { dir, source, ids } = await setup(width, height, count)
    const round = await service.generateCandidates({ project: dir, pageId: source, text: copy, combos: [{
      artDirection: 'cinematic-hero', deviceLayout: { id, primaryAssetId: ids.at(-1)!, gap: 26, frame: 'thin' },
    }] })
    const candidate = round.candidates[0]!
    const check = await service.validateDesign({ project: dir, pageIds: [candidate.pageId] })
    expect(candidate.deviceLayout).toMatchObject({ screenCount: count, primaryAssetId: ids.at(-1), effects: [] })
    expect(check.issues.filter((item) => item.severity === 'error' || blockingCopy(item.code))).toEqual([])
    expect(check.screenPresentation[candidate.pageId]!.map((item) => item.assetId).sort()).toEqual([...ids].sort())
    expect(check.screenPresentation[candidate.pageId]!.every((item) => item.integrity?.sha256Match && item.pixelCheck?.pass)).toBe(true)
  })

  it('renders the four protected effects with explicit grants and retains every complete source next to a feature inset', async () => {
    const { dir, source, ids } = await setup(1080, 1920, 3)
    const effects = { 'fan-spread': 'rotation', 'layered-stack': 'occlusion', isometric: 'perspective', 'feature-closeup': 'crop' } as const
    await service.applyOperations({ project: dir, operations: ids.flatMap((assetId) => Object.values(effects).map((effect) => ({
      op: 'set_asset_protection', assetId, grant: { effect, authorization: 'Tester allows the ' + effect + ' effect for the fictional fixture.' },
    }))) })
    const pages = []
    for (const [id, effect] of Object.entries(effects)) {
      const round = await service.generateCandidates({ project: dir, pageId: source, text: copy, combos: [
        { artDirection: 'floating-layers', deviceLayout: { id: id as DeviceLayoutId, primaryAssetId: ids[1]! } },
      ] })
      const candidate = round.candidates[0]!
      expect(candidate.deviceLayout, id).toMatchObject({ effects: [effect], missingPermissions: [], detailInset: effect === 'crop' })
      pages.push({ pageId: candidate.pageId, effect })
    }
    const result = await service.validateDesign({ project: dir, pageIds: pages.map((item) => item.pageId) })
    expect(result.issues.filter((item) => item.severity === 'error' || blockingCopy(item.code))).toEqual([])
    for (const { pageId, effect } of pages) {
      const shots = result.screenPresentation[pageId]!
      expect(shots.filter((shot) => !shot.alterations.crop).map((shot) => shot.assetId).sort()).toEqual([...ids].sort())
      expect(shots.every((shot) => shot.integrity?.sha256Match)).toBe(true)
      if (effect === 'rotation') expect(shots.some((shot) => shot.alterations.rotationDeg !== 0)).toBe(true)
      if (effect === 'perspective') expect(shots.every((shot) => shot.alterations.perspective)).toBe(true)
      if (effect === 'occlusion') expect(shots.some((shot) => shot.alterations.covered === 'yes')).toBe(true)
      if (effect === 'crop') expect(shots.filter((shot) => shot.alterations.crop).map((shot) => shot.assetId)).toEqual([ids[1]])
    }
  })
})
