import { describe, expect, it } from 'vitest'
import { assertDistinct, autoCombos, completeCombo } from '../../src/art/candidates.js'
import { compose } from '../../src/art/composer.js'
import { platformFonts } from '../../src/art/fonts.js'
import { derivePalette } from '../../src/art/palette.js'
import { listArtDirections } from '../../src/art/catalog.js'
import { applyOperations } from '../../src/engine/operations.js'
import { ART_DIRECTION_IDS, COMPOSITION_IDS, PRESENTATION_IDS } from '../../src/engine/schema.js'
import { emptyProject, fakeAsset, limits } from '../helpers.js'

const product = { base: '#f5f5f7', accent: '#e8553d', accent2: '#2bb5d8', darkUi: false, placeholderAccent: false }
const canvases: [number, number][] = [[1290, 2796], [1920, 1080], [1080, 1350]]

function build(width: number, height: number, combo: ReturnType<typeof completeCombo>, grants: string[] = []) {
  const assets = [fakeAsset('as_a', 1179, 2556), fakeAsset('as_b', 1179, 2556), fakeAsset('as_c', 1920, 1200)]
  for (const asset of assets) for (const effect of grants) asset.protection.grants[effect as 'rotation'] = { authorization: 'test', grantedAt: '' }
  const result = compose({
    width, height, combo, palette: derivePalette(product, combo.artDirection, combo.visualStyles), fonts: platformFonts('linux'), display: 'preserve', seed: 7,
    text: { headline: 'Keep your\nstreak alive', subheadline: 'Small steps, every day.', eyebrow: 'Habits', features: ['Smart reminders', 'Weekly review'] },
    items: assets.slice(0, 2).map((asset) => ({ assetId: asset.id, aspect: asset.width / asset.height, protected: true, grants: grants as never })),
  })
  const project = applyOperations(emptyProject(assets), [
    { op: 'add_page', page: { id: 'p', width, height, background: result.background } },
    ...result.layers.map((layer) => ({ op: 'add_layer', pageId: 'p', layer })),
  ], limits).project
  return { result, project }
}

describe('art composer', () => {
  it('builds valid, protection-compliant pages for every direction × composition × presentation on three canvas shapes', () => {
    let built = 0
    for (const [width, height] of canvases) {
      for (const artDirection of ART_DIRECTION_IDS) {
        for (const composition of COMPOSITION_IDS) {
          for (const presentation of PRESENTATION_IDS) {
            const combo = completeCombo({ artDirection, composition, presentation }, ['minimal'], 2)
            const { result, project } = build(width, height, combo)
            // applyOperations has already rejected any protection violation; check placement too.
            for (const rect of result.productRects) {
              expect(rect.x).toBeGreaterThanOrEqual(-0.5)
              expect(rect.y).toBeGreaterThanOrEqual(-0.5)
              expect(rect.x + rect.width).toBeLessThanOrEqual(width + 0.5)
              expect(rect.y + rect.height).toBeLessThanOrEqual(height + 0.5)
            }
            expect(project.assets.every((asset) => Object.keys(asset.protection.grants).length === 0)).toBe(true)
            built += 1
          }
        }
      }
    }
    expect(built).toBe(3 * 10 * 8 * 6)
  })

  it('is deterministic for a seed', () => {
    const combo = completeCombo({ artDirection: 'organic-art' }, [], 1)
    expect(JSON.stringify(build(1290, 2796, combo).result)).toBe(JSON.stringify(build(1290, 2796, combo).result))
  })

  it('tones expression down without permission and says so; uses it when granted', () => {
    const combo = completeCombo({ artDirection: 'neo-brutalism' }, [], 1)
    const without = build(1290, 2796, combo)
    expect(without.result.degraded.join(' ')).toMatch(/rotation permission/)
    const devices = without.project.pages[0]!.layers.filter((layer) => layer.type === 'device')
    expect(devices.every((layer) => layer.rotation === 0)).toBe(true)
    const granted = build(1290, 2796, combo, ['rotation'])
    expect(granted.result.degraded).toEqual([])
    expect(granted.project.pages[0]!.layers.some((layer) => layer.type === 'device' && layer.rotation !== 0)).toBe(true)
  })

  it('mixes a secondary direction\'s atmosphere without changing structure', () => {
    const plain = build(1290, 2796, completeCombo({ artDirection: 'typography-driven' }, [], 1)).result
    const mixed = build(1290, 2796, completeCombo({ artDirection: 'typography-driven', secondaryArtDirection: 'organic-art' }, [], 1)).result
    expect(mixed.productRects).toEqual(plain.productRects)
    expect(mixed.layers.filter((layer) => layer['name'] === 'organic form').length).toBeGreaterThan(0)
  })
})

describe('candidate rounds', () => {
  it('auto-picks contrasting combinations and refuses near-duplicates', () => {
    const combos = autoCombos(3, ['premium'], 1)
    expect(new Set(combos.map((combo) => combo.artDirection)).size).toBe(3)
    expect(new Set(combos.map((combo) => combo.composition)).size).toBe(3)
    const same = [completeCombo({ artDirection: 'cinematic-hero' }, [], 1), completeCombo({ artDirection: 'cinematic-hero', visualStyles: ['bold'] }, [], 1)]
    expect(() => assertDistinct(same)).toThrow(/not only in color or font/)
  })

  it('describes all four dimensions', () => {
    const catalog = listArtDirections()
    expect(catalog.artDirections).toHaveLength(10)
    expect(catalog.compositions).toHaveLength(8)
    expect(catalog.presentations).toHaveLength(6)
  })
})
