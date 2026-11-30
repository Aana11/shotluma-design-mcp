import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { fixture, makeService, tmpDir } from '../helpers.js'

describe('project discovery, targeted layer reads and trash', () => {
  const root = tmpDir('projects')
  const service = makeService(root)
  afterAll(() => service.close())

  it('lists projects under a root, newest first, without descending into them', async () => {
    const a = await service.createProject({ name: 'Alpha', directory: path.join(root, 'a'), width: 400, height: 400 })
    const b = await service.createProject({ name: 'Beta', directory: path.join(root, 'nested', 'b'), width: 400, height: 400 })
    await service.applyOperations({ project: b.projectPath, operations: [{ op: 'set_visual_system', visualSystem: { direction: 'preset', styles: ['minimal'], name: 'Calm' } }] })
    const listed = await service.listProjects({ root })
    expect(listed.projects.map((project) => project['name'])).toEqual(['Beta', 'Alpha'])
    expect(listed.projects[0]!['visualSystem']).toBe('Calm')
    expect(listed.projects[1]!['projectPath']).toBe(a.projectPath)
    expect((await service.listProjects({ root, maxDepth: 0 })).count).toBe(0)
  })

  it('returns only the requested layers with their stored spec', async () => {
    const created = await service.createProject({ name: 'Layers', directory: path.join(root, 'layers'), width: 1080, height: 1920 })
    const pageId = created.pages[0]!.id
    const asset = (await service.importAssets({ project: created.projectPath, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!.id
    await service.applyOperations({ project: created.projectPath, operations: [
      { op: 'add_layer', pageId, layer: { id: 'title', type: 'text', text: 'Hello', x: 80, y: 80, width: 900, style: { fontSize: 80 } } },
      { op: 'add_layer', pageId, layer: { id: 'dev', type: 'device', frame: 'phone', assetId: asset, x: 240, y: 400, width: 600 } },
    ] })
    const result = await service.inspectDesign({ project: created.projectPath, layerIds: ['title'] })
    const layers = result.pages[0]!.layers
    expect(layers.map((layer) => layer['id'])).toEqual(['title'])
    expect((layers[0]!['spec'] as { text: string }).text).toBe('Hello')
    expect(layers[0]!['measured']).toBe(true)
    await expect(service.inspectDesign({ project: created.projectPath, layerIds: ['nope'] })).rejects.toThrow(/not found/)
  })

  it('reports the scale of a cropped image against the cropped width', async () => {
    const created = await service.createProject({ name: 'Crop', directory: path.join(root, 'crop'), width: 1200, height: 800 })
    const pageId = created.pages[0]!.id
    const asset = (await service.importAssets({ project: created.projectPath, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!
    await service.applyOperations({ project: created.projectPath, operations: [
      { op: 'set_asset_protection', assetId: asset.id, grant: { effect: 'crop', authorization: 'User: "crop one card"' } },
      { op: 'add_layer', pageId, layer: { id: 'mag', type: 'image', assetId: asset.id, x: 100, y: 100, width: 540, crop: { x: 0.1, y: 0.3, width: 0.5, height: 0.1 } } },
    ] })
    const layer = (await service.inspectDesign({ project: created.projectPath, layerIds: ['mag'], measure: false })).pages[0]!.layers[0]!
    expect((layer['asset'] as { displayScale: number }).displayScale).toBeCloseTo(540 / (asset.width * 0.5), 2)
  })

  it('moves a project to a recoverable trash only with the exact name', async () => {
    const created = await service.createProject({ name: 'Old draft', directory: path.join(root, 'old'), width: 400, height: 400 })
    await expect(service.deleteProject({ project: created.projectPath, confirm: 'old draft' })).rejects.toThrow(/confirm/)
    const moved = await service.deleteProject({ project: created.projectPath, confirm: 'Old draft' })
    expect(fs.existsSync(created.projectPath)).toBe(false)
    expect(fs.existsSync(path.join(moved.movedTo, 'design.json'))).toBe(true)
    expect(path.basename(path.dirname(moved.movedTo))).toBe('.shotluma-trash')
    expect((await service.listProjects({ root })).projects.map((project) => project['name'])).not.toContain('Old draft')
    await expect(service.deleteProject({ project: root, confirm: 'x' })).rejects.toThrow()
  })
})
