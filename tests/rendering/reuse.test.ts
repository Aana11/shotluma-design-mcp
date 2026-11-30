/**
 * Reusing an existing project: replace one screenshot, edit copy, change the
 * background, move one layer, re-export. Everything not touched must stay
 * exactly as it was — no rebuild of the project.
 */
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { sha256 } from '../../src/assets/inspect.js'
import type { Project } from '../../src/engine/schema.js'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())

const read = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8')) as Project

describe('project reuse', () => {
  it('edits an exported project in place and re-exports only what changed', async () => {
    const created = await service.createProject({ name: 'Reuse', directory: path.join(tmpDir('reuse'), 'p'), pages: [{ id: 'one', width: 1080, height: 1920 }, { id: 'two', width: 1080, height: 1920 }] })
    const dir = created.projectPath
    const imported = await service.importAssets({ project: dir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }, { path: fixture('phone-stats.png'), purpose: 'screenshot' }] })
    const [notes, stats] = imported.assets.map((asset) => asset.id) as [string, string]
    for (const [pageId, assetId] of [['one', notes], ['two', stats]] as const) {
      await service.generateLayout({ project: dir, pageId, assetIds: [assetId], style: 'centered', text: { headline: 'Original\nheadline', subheadline: 'Original sub' }, apply: { variant: 1, mode: 'replace' } })
    }
    const first = await service.exportDesign({ project: dir })
    const before = read(dir)
    const pngBefore = first.files.map((file) => sha256(fs.readFileSync(file.path)))

    // New screenshot version for page one.
    const replacement = await service.importAssets({ project: dir, assets: [{ path: fixture('phone-settings.png'), purpose: 'screenshot' }] })
    const pageOne = before.pages.find((page) => page.id === 'one')!
    const headline = pageOne.layers.find((layer) => layer.name === 'headline')!
    const sub = pageOne.layers.find((layer) => layer.name === 'subheadline')!
    const result = await service.applyOperations({ project: dir, expectedRevision: read(dir).revision, operations: [
      { op: 'replace_asset', fromAssetId: notes, toAssetId: replacement.assets[0]!.id, pageIds: ['one'] },
      { op: 'update_layer', pageId: 'one', layerId: headline.id, patch: { text: 'New\nheadline' } },
      { op: 'set_background', pageId: 'one', background: { type: 'solid', color: '#fde68a' } },
      { op: 'update_layer', pageId: 'one', layerId: sub.id, patch: { y: sub.y + 20 } },
    ] })
    expect(result.changedPages.map((page) => page.id)).toEqual(['one'])
    const after = read(dir)

    // Page two untouched, byte for byte in the document.
    expect(after.pages.find((page) => page.id === 'two')).toEqual(before.pages.find((page) => page.id === 'two'))
    // Page one: same layer ids and order; only the edited fields changed.
    const afterOne = after.pages.find((page) => page.id === 'one')!
    expect(afterOne.layers.map((layer) => layer.id)).toEqual(pageOne.layers.map((layer) => layer.id))
    for (const layer of afterOne.layers) {
      const old = pageOne.layers.find((candidate) => candidate.id === layer.id)!
      if (layer.id === headline.id) expect({ ...layer, text: 'x' }).toEqual({ ...old, text: 'x' })
      else if (layer.id === sub.id) expect({ ...layer, y: 0 }).toEqual({ ...old, y: 0 })
      else if (layer.type === 'device') expect({ ...layer, assetId: 'x', height: 0 }).toEqual({ ...old, assetId: 'x', height: 0 })
      else expect(layer).toEqual(old)
    }
    // Original assets keep their files and hashes; page two still uses the old screenshot.
    for (const asset of before.assets) {
      expect(sha256(fs.readFileSync(path.join(dir, asset.file)))).toBe(asset.sha256)
    }
    expect((after.pages[1]!.layers.find((layer) => layer.type === 'device') as { assetId: string }).assetId).toBe(stats)

    const second = await service.exportDesign({ project: dir })
    expect(second.outputDir).not.toBe(first.outputDir) // never overwrites the earlier export
    const pngAfter = second.files.map((file) => sha256(fs.readFileSync(file.path)))
    expect(pngAfter[0]).not.toBe(pngBefore[0]) // page one changed
    expect(pngAfter[1]).toBe(pngBefore[1]) // page two re-rendered identically (deterministic renderer)
    for (const file of second.files) expect((await sharp(file.path).metadata()).width).toBe(1080)
    // Explicit overwrite is refused unless asked for
    await expect(service.exportDesign({ project: dir, outputDir: second.outputDir })).rejects.toMatchObject({ code: 'OUTPUT_EXISTS' })
  })
})
