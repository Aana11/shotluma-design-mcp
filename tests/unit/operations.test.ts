import { describe, expect, it } from 'vitest'
import { applyOperations, deepMerge } from '../../src/engine/operations.js'
import { Color, Project } from '../../src/engine/schema.js'
import { DesignError } from '../../src/errors.js'
import { emptyProject, fakeAsset, limits } from '../helpers.js'

const withPage = (assets = [fakeAsset('as_shot', 1080, 2340), fakeAsset('as_logo', 512, 512, 'logo'), fakeAsset('as_deco', 800, 600, 'decoration', false)]) =>
  applyOperations(emptyProject(assets), [{ op: 'add_page', page: { id: 'p1', width: 1080, height: 1920 } }], limits).project

const expectError = (fn: () => unknown, code: string) => {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(DesignError)
    expect((error as DesignError).code).toBe(code)
    return error as DesignError
  }
  throw new Error(`expected ${code}`)
}

describe('schema', () => {
  it('accepts safe colors and rejects CSS injection', () => {
    for (const ok of ['#fff', '#ffffff80', 'rgb(1,2,3)', 'rgba(1, 2, 3, 0.5)', 'transparent']) expect(Color.safeParse(ok).success).toBe(true)
    for (const bad of ['red;background:url(http://x)', 'url(x)', 'expression(1)', '#gggggg', 'rgb(1,2,3);}']) expect(Color.safeParse(bad).success).toBe(false)
  })

  it('validates a whole project document', () => {
    expect(Project.safeParse(withPage()).success).toBe(true)
    expect(Project.safeParse({ ...withPage(), schemaVersion: 99 }).success).toBe(false)
  })
})

describe('canvas', () => {
  it('creates pages of arbitrary sizes', () => {
    const sizes = [[1080, 1920], [1080, 1350], [1290, 2796], [1920, 1080], [1920, 1280], [777, 1333], [16, 16]]
    const project = applyOperations(emptyProject(), sizes.map(([width, height], i) => ({ op: 'add_page', page: { id: `p${i}`, width, height } })), limits).project
    expect(project.pages.map((page) => [page.width, page.height])).toEqual(sizes)
  })

  it('enforces canvas limits', () => {
    expectError(() => applyOperations(emptyProject(), [{ op: 'add_page', page: { width: 20000, height: 100 } }], limits), 'CANVAS_TOO_LARGE')
    expectError(() => applyOperations(emptyProject(), [{ op: 'add_page', page: { width: 8000, height: 8000 } }], limits), 'CANVAS_TOO_LARGE')
  })

  it('resizes the canvas with update_page', () => {
    const project = applyOperations(withPage(), [{ op: 'update_page', pageId: 'p1', width: 1290, height: 2796 }], limits).project
    expect(project.pages[0]).toMatchObject({ width: 1290, height: 2796 })
  })
})

describe('layer operations', () => {
  it('adds, updates, reorders, groups and removes layers', () => {
    let project = withPage()
    project = applyOperations(project, [
      { op: 'add_layer', pageId: 'p1', layer: { id: 'a', type: 'shape', shape: 'rect', x: 0, y: 0, width: 100, height: 100 } },
      { op: 'add_layer', pageId: 'p1', layer: { id: 'b', type: 'text', text: 'Hello', x: 10, y: 10, width: 300 } },
      { op: 'add_layer', pageId: 'p1', layer: { id: 'c', type: 'shape', shape: 'ellipse', x: 500, y: 500, width: 50, height: 50 } },
      { op: 'update_layer', pageId: 'p1', layerId: 'b', patch: { style: { fontSize: 80, color: '#ff0000' } } },
      { op: 'reorder_layer', pageId: 'p1', layerId: 'c', position: 'back' },
    ], limits).project
    const page = project.pages[0]!
    expect(page.layers.map((layer) => layer.id)).toEqual(['c', 'a', 'b'])
    const text = page.layers[2]!
    expect(text.type === 'text' && text.style.fontSize).toBe(80)
    expect(text.type === 'text' && text.style.fontWeight).toBe(400) // deep merge kept defaults
    project = applyOperations(project, [{ op: 'group_layers', pageId: 'p1', layerIds: ['a', 'c'], groupId: 'g' }], limits).project
    const group = project.pages[0]!.layers.find((layer) => layer.id === 'g')!
    expect(group.type).toBe('group')
    expect(group).toMatchObject({ x: 0, y: 0, width: 550, height: 550 })
    project = applyOperations(project, [{ op: 'update_layer', pageId: 'p1', layerId: 'g', patch: { x: 100 } }, { op: 'ungroup', pageId: 'p1', groupId: 'g' }], limits).project
    expect(project.pages[0]!.layers.map((layer) => [layer.id, layer.x])).toEqual([['c', 600], ['a', 100], ['b', 10]])
    project = applyOperations(project, [{ op: 'remove_layer', pageId: 'p1', layerId: 'a' }], limits).project
    expect(project.pages[0]!.layers.map((layer) => layer.id)).toEqual(['c', 'b'])
    expect(project.revision).toBe(5)
  })

  it('rolls back the whole batch when one operation fails', () => {
    const before = withPage()
    const snapshot = JSON.stringify(before)
    const error = expectError(() => applyOperations(before, [
      { op: 'add_layer', pageId: 'p1', layer: { id: 'ok', type: 'shape', shape: 'rect', x: 0, y: 0, width: 10, height: 10 } },
      { op: 'update_layer', pageId: 'p1', layerId: 'missing', patch: { x: 1 } },
    ], limits), 'LAYER_NOT_FOUND')
    expect((error.details as { failedIndex: number }).failedIndex).toBe(1)
    expect(JSON.stringify(before)).toBe(snapshot)
  })

  it('rolls back when the final state violates protection', () => {
    const before = withPage()
    expectError(() => applyOperations(before, [
      { op: 'add_layer', pageId: 'p1', layer: { id: 'd', type: 'device', assetId: 'as_shot', x: 0, y: 0, width: 400 } },
      { op: 'update_layer', pageId: 'p1', layerId: 'd', patch: { rotation: 8 } },
    ], limits), 'PROTECTION_VIOLATION')
    expect(before.pages[0]!.layers).toHaveLength(0)
  })

  it('rejects duplicate ids, unknown pages, missing assets and id/type patches', () => {
    const project = applyOperations(withPage(), [{ op: 'add_layer', pageId: 'p1', layer: { id: 'x', type: 'shape', shape: 'rect', x: 0, y: 0, width: 1, height: 1 } }], limits).project
    expectError(() => applyOperations(project, [{ op: 'add_layer', pageId: 'p1', layer: { id: 'x', type: 'shape', shape: 'rect', x: 0, y: 0, width: 1, height: 1 } }], limits), 'DUPLICATE_ID')
    expectError(() => applyOperations(project, [{ op: 'set_background', pageId: 'nope', background: { type: 'solid', color: '#000000' } }], limits), 'PAGE_NOT_FOUND')
    expectError(() => applyOperations(project, [{ op: 'add_layer', pageId: 'p1', layer: { type: 'image', assetId: 'as_nope', x: 0, y: 0, width: 10 } }], limits), 'INCONSISTENT_PROJECT')
    expectError(() => applyOperations(project, [{ op: 'update_layer', pageId: 'p1', layerId: 'x', patch: { type: 'text' } }], limits), 'INVALID_INPUT')
    expectError(() => applyOperations(project, [{ op: 'explode' }], limits), 'INVALID_INPUT')
  })

  it('limits batch size', () => {
    const ops = Array.from({ length: limits.maxOperationsPerBatch + 1 }, () => ({ op: 'rename_project', name: 'x' }))
    expectError(() => applyOperations(withPage(), ops, limits), 'TOO_MANY_OPERATIONS')
  })

  it('deep merges patches and deletes keys with null', () => {
    expect(deepMerge({ a: 1, b: { c: 2, d: 3 }, e: [1] }, { b: { c: 9 }, e: [2, 3], a: null })).toEqual({ b: { c: 9, d: 3 }, e: [2, 3] })
  })
})

describe('content protection', () => {
  const add = (layer: Record<string, unknown>) => applyOperations(withPage(), [{ op: 'add_layer', pageId: 'p1', layer: { id: 'l', x: 10, y: 10, width: 300, ...layer } }], limits)

  it('allows position, uniform scale and stacking for protected screenshots', () => {
    const project = add({ type: 'image', assetId: 'as_shot' }).project
    const resized = applyOperations(project, [{ op: 'update_layer', pageId: 'p1', layerId: 'l', patch: { x: 50, y: 60, width: 500 } }], limits).project
    expect(resized.pages[0]!.layers[0]).toMatchObject({ x: 50, y: 60, width: 500, fit: 'contain' })
  })

  it('blocks stretch, crop, rotation, perspective, opacity and logo-as-screen', () => {
    expectError(() => add({ type: 'image', assetId: 'as_shot', height: 100, fit: 'fill' }), 'PROTECTION_VIOLATION')
    expectError(() => add({ type: 'image', assetId: 'as_shot', height: 100, fit: 'cover' }), 'PROTECTION_VIOLATION')
    expectError(() => add({ type: 'image', assetId: 'as_shot', crop: { x: 0, y: 0, width: 0.5, height: 0.5 } }), 'PROTECTION_VIOLATION')
    expectError(() => add({ type: 'device', assetId: 'as_shot', rotation: 5 }), 'PROTECTION_VIOLATION')
    expectError(() => add({ type: 'device', assetId: 'as_shot', perspective: { rotateY: 20 } }), 'PROTECTION_VIOLATION')
    expectError(() => add({ type: 'image', assetId: 'as_logo', opacity: 0.5 }), 'PROTECTION_VIOLATION')
    expectError(() => add({ type: 'device', assetId: 'as_logo' }), 'PROTECTION_VIOLATION')
    // non-protected decoration may do all of it
    expect(add({ type: 'image', assetId: 'as_deco', height: 100, fit: 'fill', rotation: 20, opacity: 0.3 }).project.pages[0]!.layers).toHaveLength(1)
  })

  it('applies parent group rotation and opacity to protected children', () => {
    const project = applyOperations(withPage(), [{ op: 'add_layer', pageId: 'p1', layer: { id: 'g', type: 'group', x: 0, y: 0, width: 500, height: 900, children: [{ id: 'd', type: 'device', assetId: 'as_shot', x: 0, y: 0, width: 400 }] } }], limits).project
    expectError(() => applyOperations(project, [{ op: 'update_layer', pageId: 'p1', layerId: 'g', patch: { rotation: -4 } }], limits), 'PROTECTION_VIOLATION')
    expectError(() => applyOperations(project, [{ op: 'update_layer', pageId: 'p1', layerId: 'g', patch: { opacity: 0.4 } }], limits), 'PROTECTION_VIOLATION')
  })

  it('lifts a restriction only with a recorded authorization', () => {
    const granted = applyOperations(withPage(), [{ op: 'set_asset_protection', assetId: 'as_shot', grant: { effect: 'rotation', authorization: 'User: "tilt the phone a little"' } }], limits).project
    expect(granted.audit.at(-1)?.detail).toContain('tilt the phone')
    const tilted = applyOperations(granted, [{ op: 'add_layer', pageId: 'p1', layer: { type: 'device', assetId: 'as_shot', x: 0, y: 0, width: 300, rotation: -6 } }], limits)
    expect(tilted.project.pages[0]!.layers).toHaveLength(1)
    expectError(() => applyOperations(withPage(), [{ op: 'set_asset_protection', assetId: 'as_shot', enabled: false }], limits), 'AUTHORIZATION_REQUIRED')
  })

  it('keeps device aspect when only height is patched', () => {
    const project = add({ type: 'device', frame: 'phone', assetId: 'as_shot' }).project
    const before = project.pages[0]!.layers[0]!
    const after = applyOperations(project, [{ op: 'update_layer', pageId: 'p1', layerId: 'l', patch: { height: (before as { height: number }).height * 2 } }], limits).project.pages[0]!.layers[0]!
    expect(after.width).toBeCloseTo(before.width * 2, 2)
  })

  it('replaces assets across pages and records it', () => {
    let project = withPage([fakeAsset('as_a', 1080, 2340), fakeAsset('as_b', 1179, 2556)])
    project = applyOperations(project, [
      { op: 'duplicate_page', pageId: 'p1', newPageId: 'p2' },
      { op: 'add_layer', pageId: 'p1', layer: { id: 'd', type: 'device', assetId: 'as_a', x: 0, y: 0, width: 300 } },
      { op: 'add_layer', pageId: 'p2', layer: { id: 'd', type: 'device', assetId: 'as_a', x: 0, y: 0, width: 300 } },
    ], limits).project
    const replaced = applyOperations(project, [{ op: 'replace_asset', fromAssetId: 'as_a', toAssetId: 'as_b', pageIds: ['p2'] }], limits).project
    expect(replaced.pages.map((page) => (page.layers[0] as { assetId: string }).assetId)).toEqual(['as_a', 'as_b'])
  })
})
