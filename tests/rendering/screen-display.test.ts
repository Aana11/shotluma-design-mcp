import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())

describe('screen display transparency end to end', () => {
  it('explains, warns on mismatch, exports a report and previews the modes', async () => {
    const created = await service.createProject({ name: 'display', directory: path.join(tmpDir('display'), 'project'), width: 1080, height: 1920 })
    const dir = created.projectPath
    const pageId = created.pages[0]!.id
    const assetId = (await service.importAssets({ project: dir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!.id
    await service.applyOperations({
      project: dir,
      operations: [
        { op: 'add_layer', pageId, layer: { id: 'dev', type: 'device', frame: 'phone', assetId, x: 290, y: 420, width: 500 } },
        { op: 'set_screen_display', scope: 'project', mode: 'rounded', source: 'user', reason: 'User asked for real-looking phones' },
      ],
    })

    const inspected = await service.inspectDesign({ project: dir, measure: false })
    const entry = inspected.pages[0]!.screenPresentation[0]!
    expect(entry.requested).toMatchObject({ mode: 'rounded', level: 'project', chosenBy: 'user' })
    expect(entry.effective.capped).toBe(true)

    const validation = await service.validateDesign({ project: dir })
    expect(validation.exportReady).toBe(true)
    expect(validation.issues.map((issue) => issue.code)).toContain('ROUNDED_DISPLAY_CAPPED')
    expect(validation.screenDisplayNotice).toMatch(/cornerRadius/)
    expect(validation.screenPresentation[pageId]![0]!.integrity).toEqual({ fileExists: true, sha256Match: true })
    expect(validation.screenPresentation[pageId]![0]!.pixelCheck?.pass).toBe(true)

    const preview = await service.previewScreenDisplay({ project: dir })
    expect(preview.panels.map((panel) => panel.variant)).toEqual(['original', 'rectangle', 'preserve', 'rounded', 'rounded-with-permission'])
    expect(preview.permission).toEqual({ needed: true, granted: false })
    expect(preview.current).toMatchObject({ mode: 'rounded', drawn: 'rounded', level: 'project' })
    expect(['plain', 'some-content', 'content']).toContain(preview.cornerContent.verdict)
    expect(fs.existsSync(preview.sheet)).toBe(true)
    const permitted = preview.panels.find((panel) => panel.variant === 'rounded-with-permission')!
    expect(permitted.percentHidden).toBeGreaterThan(preview.panels.find((panel) => panel.variant === 'rounded')!.percentHidden)

    const exported = await service.exportDesign({ project: dir })
    const report = JSON.parse(fs.readFileSync(exported.report, 'utf8'))
    expect(report.screenPresentation[pageId][0]).toMatchObject({ layerId: 'dev', matchesRequest: false })
    expect(exported.screenDisplayNotice).toBeTruthy()
    await expect(service.exportDesign({ project: dir, outputDir: path.dirname(exported.report) })).rejects.toMatchObject({ code: 'OUTPUT_EXISTS' })

    // The stored project still has no screenDisplay on the layer: inheritance is a view.
    const stored = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'))
    expect(stored.pages[0].layers[0].frameOptions.screenDisplay).toBeUndefined()
    expect(stored.schemaVersion).toBe(2)
  })
})
