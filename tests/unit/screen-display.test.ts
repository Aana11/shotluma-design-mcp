import { describe, expect, it } from 'vitest'
import { applyOperations } from '../../src/engine/operations.js'
import { effectiveProject, presentationReport, resolveChoice } from '../../src/presentation/screen-display.js'
import type { DeviceLayer } from '../../src/engine/schema.js'
import { emptyProject, fakeAsset, limits } from '../helpers.js'

const setup = () => applyOperations(emptyProject([fakeAsset('as_shot', 1179, 2556)]), [
  { op: 'add_page', page: { id: 'p1', width: 1290, height: 2796 } },
  { op: 'add_page', page: { id: 'p2', width: 1290, height: 2796 } },
  { op: 'add_layer', pageId: 'p1', layer: { id: 'd1', type: 'device', frame: 'phone', assetId: 'as_shot', x: 200, y: 600, width: 880 } },
  { op: 'add_layer', pageId: 'p2', layer: { id: 'd2', type: 'device', frame: 'phone', assetId: 'as_shot', x: 200, y: 600, width: 880 } },
], limits).project

const device = (project: ReturnType<typeof setup>, pageId: string) => project.pages.find((p) => p.id === pageId)!.layers[0] as DeviceLayer

describe('screen display precedence: layer > page > project > safe default', () => {
  it('falls back to the safe default and leaves 0.3 projects untouched', () => {
    const project = setup()
    expect(resolveChoice(project, project.pages[0]!, device(project, 'p1'))).toMatchObject({ mode: 'preserve', level: 'default', chosenBy: 'engine' })
    expect(effectiveProject(project)).toBe(project)
  })

  it('resolves each level and records who chose it', () => {
    let project = applyOperations(setup(), [{ op: 'set_screen_display', scope: 'project', mode: 'rounded', source: 'user', reason: 'User wants real phones' }], limits).project
    expect(project.visualSystem?.screenDisplayPreference).toMatchObject({ mode: 'rounded', source: 'user' })
    expect(resolveChoice(project, project.pages[0]!, device(project, 'p1'))).toMatchObject({ mode: 'rounded', level: 'project', chosenBy: 'user' })

    project = applyOperations(project, [{ op: 'set_screen_display', scope: 'page', pageId: 'p2', mode: 'rectangle', source: 'ai', reason: 'tutorial page' }], limits).project
    expect(resolveChoice(project, project.pages[1]!, device(project, 'p2'))).toMatchObject({ mode: 'rectangle', level: 'page', reason: 'tutorial page' })

    project = applyOperations(project, [{ op: 'set_screen_display', scope: 'layer', pageId: 'p2', layerId: 'd2', mode: 'preserve', source: 'user' }], limits).project
    expect(resolveChoice(project, project.pages[1]!, device(project, 'p2'))).toMatchObject({ mode: 'preserve', level: 'layer', chosenBy: 'user' })

    project = applyOperations(project, [{ op: 'set_screen_display', scope: 'layer', pageId: 'p2', layerId: 'd2', mode: null }], limits).project
    expect(resolveChoice(project, project.pages[1]!, device(project, 'p2')).level).toBe('page')
    expect(project.audit.filter((entry) => entry.action === 'set_screen_display')).toHaveLength(4)
  })

  it('never grants a protection effect, and reports the capped result as a mismatch', () => {
    const project = applyOperations(setup(), [{ op: 'set_screen_display', scope: 'project', mode: 'rounded', source: 'user' }], limits).project
    expect(project.assets[0]!.protection.grants).toEqual({})
    const [entry] = presentationReport(project, project.pages[0]!)
    expect(entry).toMatchObject({ layerId: 'd1', effective: { mode: 'rounded', capped: true }, matchesRequest: false })
    expect(entry!.mismatch).toMatch(/cornerRadius/)
    // Device height follows the drawn mode, so stored geometry matches the render.
    const preserve = setup()
    expect(device(project, 'p1').height).not.toBe(device(preserve, 'p1').height)
  })

  it('matches the request once the user granted cornerRadius', () => {
    const project = applyOperations(setup(), [
      { op: 'set_screen_display', scope: 'project', mode: 'rounded', source: 'user' },
      { op: 'set_asset_protection', assetId: 'as_shot', grant: { effect: 'cornerRadius', authorization: 'User: "cut the real corners, fine"' } },
    ], limits).project
    const [entry] = presentationReport(project, project.pages[0]!)
    expect(entry).toMatchObject({ matchesRequest: true, effective: { capped: false } })
    expect(entry!.effective.percentHidden).toBeGreaterThan(0.5)
    expect(entry!.authorizations[0]).toMatchObject({ effect: 'cornerRadius' })
  })
})
