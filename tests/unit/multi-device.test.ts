import { describe, expect, it } from 'vitest'
import { compareDeviceStructures, deviceStructure } from '../../src/art/candidates.js'
import { planDevices } from '../../src/art/multi-device.js'
import { DEVICE_LAYOUT_IDS, type DeviceLayout } from '../../src/engine/schema.js'

const area = { x: 75, y: 540, width: 930, height: 1280 }
const phones = ['primary', 'secondary', 'third'].map((assetId) => ({ assetId, aspect: 0.48, screenPerWidth: 0.90, protected: true, grants: [] as ('rotation' | 'occlusion' | 'perspective' | 'crop')[] }))
const plan = (layout: DeviceLayout, items = phones) => planDevices({ area, shortEdge: 1080, items, layout, detailAspect: 0.46 })
const intersects = (a: typeof area, b: typeof area) => Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) + 0.005
  && Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y) + 0.005

describe('multi-device layout planner', () => {
  it('preserves and contains all full screenshots with default protection in every layout', () => {
    for (const id of DEVICE_LAYOUT_IDS) {
      const result = plan({ id })
      expect(result.report.effects, id).toEqual([])
      expect(result.report.effective, id).toBe(id)
      expect(result.placements.map((placement) => placement.assetId).sort(), id).toEqual(phones.map((item) => item.assetId).sort())
      for (const [i, { rect, bounds }] of result.placements.entries()) {
        expect(rect.width / rect.height, id).toBeCloseTo(phones[i]!.aspect)
        expect(bounds.x, id).toBeGreaterThanOrEqual(area.x)
        expect(bounds.y, id).toBeGreaterThanOrEqual(area.y)
        expect(bounds.x + bounds.width, id).toBeLessThanOrEqual(area.x + area.width)
        expect(bounds.y + bounds.height, id).toBeLessThanOrEqual(area.y + area.height)
        expect(result.placements.slice(i + 1).some((other) => intersects(bounds, other.bounds)), id).toBe(false)
      }
    }
  })

  it('holds the requested relative position, selected main screen and explicitly weighted freeform layout', () => {
    const result = plan({ id: 'freeform', primaryAssetId: 'secondary', gap: 56, anchors: [
      { assetId: 'secondary', x: 0.12, y: 0.48, weight: 1.65 },
      { assetId: 'primary', x: 0.85, y: 0.02 },
      { assetId: 'third', x: 0.85, y: 0.98 },
    ] })
    const [hero, above, below] = result.placements
    expect(result.report.primaryAssetId).toBe('secondary')
    expect(result.report.gap).toBe(56)
    expect(hero!.rect.width).toBeGreaterThan(above!.rect.width * 1.4)
    expect(hero!.rect.x).toBeLessThan(above!.rect.x)
    expect(above!.rect.y).toBeLessThan(below!.rect.y)
  })

  it('ignores translation, uniform scale and paint order, but spots a change of relative sizing or topology', () => {
    const row = plan({ id: 'linear-array' }).placements.map(({ rect }) => rect)
    const moved = row.map(({ x, y, width, height }) => ({ x: x * 0.6 + 1500, y: y * 0.6 - 560, width: width * 0.6, height: height * 0.6 })).reverse()
    expect(compareDeviceStructures(deviceStructure(row), deviceStructure(moved))).toMatchObject({ distinct: false, centerDistance: 0, sizeDifference: 0 })
    const hero = plan({ id: 'center-hero' }).placements.map(({ rect }) => rect)
    expect(compareDeviceStructures(deviceStructure(row), deviceStructure(hero)).distinct).toBe(true)
    expect(deviceStructure(plan({ id: 'staggered' }).placements.map(({ rect }) => rect)).topology).toBe('staggered')
    const upright = plan({ id: 'triangular' }).placements.map(({ rect }) => rect)
    const inverted = plan({ id: 'triangular', inverted: true }).placements.map(({ rect }) => rect)
    expect(deviceStructure(upright).topology).toBe('rows-1+2')
    expect(deviceStructure(inverted).topology).toBe('rows-2+1')
    expect(compareDeviceStructures(deviceStructure(upright), deviceStructure(inverted)).distinct).toBe(true)
  })

  it('reports readability and takes a safe compact alternative when anchor placement is impossible', () => {
    const same = phones.map(({ assetId }) => ({ assetId, x: 0.5, y: 0.5 }))
    const compact = plan({ id: 'freeform', gap: 800, minSide: 480, anchors: same })
    expect(compact.report).toMatchObject({ effective: 'compact-gallery', targetMinSide: 480, effects: [] })
    expect(compact.placements).toHaveLength(3)
    expect(compact.report.minScreenSide).toBeLessThan(480)
    expect(compact.notes.join(' ')).toMatch(/readable size/)
  })

  it('uses only the named effect, and includes a full copy of the source before an authorized inset', () => {
    const effects = { 'fan-spread': 'rotation', 'layered-stack': 'occlusion', isometric: 'perspective', 'feature-closeup': 'crop' } as const
    for (const [id, grant] of Object.entries(effects)) {
      expect(plan({ id: id as DeviceLayout['id'] }).report.missingPermissions, id).toEqual([grant])
      const result = plan({ id: id as DeviceLayout['id'] }, phones.map((item) => ({ ...item, grants: [grant] })))
      expect(result.report.effects, id).toEqual([grant])
      expect(result.report.missingPermissions).toEqual([])
      expect(result.placements.filter((layer) => !layer.crop)).toHaveLength(3)
      expect(result.placements.filter((layer) => layer.crop)).toHaveLength(grant === 'crop' ? 1 : 0)
    }
    const single = plan({ id: 'isometric' }, [{ ...phones[0]!, grants: ['perspective'] }])
    expect(single.report).toMatchObject({ effective: 'isometric', effects: ['perspective'], screenCount: 1 })
  })
})
