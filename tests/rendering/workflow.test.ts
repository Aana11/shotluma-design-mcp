import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { makeService, fixture, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())

async function project(name: string, count = 3) {
  const dir = path.join(tmpDir(name), 'project')
  const created = await service.createProject({ name, directory: dir, width: 1080, height: 1920, workflowMode: 'explore' })
  const imported = await service.importAssets({
    project: dir,
    assets: ['phone-notes.png', 'phone-stats.png', 'phone-settings.png', 'tablet-library.png'].slice(0, count).map((file) => ({ path: fixture(file), purpose: 'screenshot' })),
  })
  return { dir, sourceId: created.pages[0]!.id, created, assets: imported.assets }
}

describe('interactive design work', () => {
  it('renders three distinct options and only exports the promoted user choice, including after a restart', async () => {
    const { dir, sourceId, created, assets } = await project('portrait-promo')
    expect(created).toMatchObject({ workflowMode: 'explore', requiresUserDecision: true, workflowStage: 'brief_ready', studioRecommendation: { offer: true, launch: 'on_request' } })
    const generated = await service.generateCandidates({ project: dir, pageId: sourceId, text: { headline: 'Make room for ideas', subheadline: 'Keep your day in focus.' } })
    expect(generated.candidates).toHaveLength(3)
    expect(generated.differences.every((pair) => pair.distinct)).toBe(true)
    expect(generated.differences.every((pair) => pair.deviceArrangement.distinct)).toBe(true)
    expect(generated.candidates.map((option) => option.deviceLayout?.effective)).toEqual(['linear-array', 'asymmetric', 'floating-depth'])
    const selected = generated.candidates[1]!
    const firstPreview = await service.renderPreview({ project: dir })
    expect(firstPreview.result).toMatchObject({ workflowStage: 'awaiting_selection', requiresUserDecision: true, candidateCount: 3, studioRecommendation: { offer: true }, comparisonSheet: { pages: generated.activeCandidateIds } })
    expect(firstPreview.images).toHaveLength(0)
    for (const preview of firstPreview.result.previews) {
      expect(preview).toMatchObject({ width: 540, height: 960, canvasWidth: 1080, canvasHeight: 1920 })
      expect((await sharp(preview.file).metadata()).height).toBe(960)
      expect(preview.screenPresentation.map((item) => item.assetId).sort()).toEqual(assets.map((item) => item.id).sort())
      for (const shot of preview.screenPresentation) {
        expect(shot.protected).toBe(true)
        expect(shot.alterations).toMatchObject({ rotationDeg: 0, perspective: false, crop: false, covered: 'no', previewResampling: 'downscaled' })
      }
      expect(preview.summary.errors).toBe(0)
    }
    const sheetPath = firstPreview.result.comparisonSheet!.file
    await fs.rm(sheetPath)
    await fs.mkdir(sheetPath)
    const retry = await service.renderPreview({ project: dir })
    expect(retry.result.timingMs.cacheHits).toBe(3)
    expect(retry.result.comparisonFailure).toMatch(/individual previews/)
    expect(retry.result.previews).toHaveLength(3)
    const smaller = await service.renderPreview({ project: dir, maxSide: 400 })
    expect(smaller.result.previews[0]).toMatchObject({ width: 225, height: 400 })
    expect(smaller.result.timingMs.cacheHits).toBe(0)
    await expect(service.exportDesign({ project: dir, pageIds: [selected.pageId] })).rejects.toMatchObject({ code: 'DESIGN_DECISION_REQUIRED' })
    const recommendation = await service.manageCandidates({ project: dir, action: 'select', pageId: selected.pageId, by: 'ai', note: 'B is my recommendation' })
    expect(recommendation).toMatchObject({ requiresUserDecision: true })
    await expect(service.manageCandidates({ project: dir, action: 'promote', pageId: selected.pageId })).rejects.toMatchObject({ code: 'DESIGN_DECISION_REQUIRED' })
    await expect(service.manageCandidates({ project: dir, action: 'select', pageId: selected.pageId, by: 'user' })).rejects.toMatchObject({ code: 'AUTHORIZATION_REQUIRED' })
    // The user opts for chat and chooses B.
    const confirmed = await service.manageCandidates({ project: dir, action: 'select', pageId: selected.pageId, by: 'user', note: 'Skip Studio and use B.' })
    expect(confirmed).toMatchObject({ workflowStage: 'direction_confirmed', designDecisionSummary: { source: 'user', pageId: selected.pageId, round: generated.round } })
    const before = (await service.load(dir)).project.pages.find((page) => page.id === selected.pageId)!
    const restarted = makeService()
    try {
      const opened = await restarted.openProject({ project: dir })
      expect(opened).toMatchObject({ workflowStage: 'direction_confirmed', visualSystem: { status: 'confirmed' } })
      expect(opened.assets.every((asset) => asset.integrity?.sha256Match)).toBe(true)
      await restarted.manageCandidates({ project: dir, action: 'promote', pageId: selected.pageId })
      const after = (await restarted.load(dir)).project.pages.find((page) => page.id === selected.pageId)!
      expect(after.layers).toEqual(before.layers)
      await expect(restarted.applyOperations({ project: dir, operations: [{ op: 'update_page', pageId: generated.candidates[0]!.pageId, preview: null }] })).rejects.toMatchObject({ code: 'CANDIDATE_PREVIEW_ONLY' })
      await expect(restarted.exportDesign({ project: dir, pageIds: [generated.candidates[0]!.pageId] })).rejects.toMatchObject({ code: 'CANDIDATE_PREVIEW_ONLY' })
      const validation = await restarted.validateDesign({ project: dir })
      expect(validation).toMatchObject({ exportReady: true, workflowStage: 'validated' })
      expect(validation.fidelity[selected.pageId]).toHaveLength(3)
      const exported = await restarted.exportDesign({ project: dir })
      expect(exported).toMatchObject({ workflowStage: 'exported', files: [{ pageId: selected.pageId, width: 1080, height: 1920 }] })
      expect(exported.screenPresentation[selected.pageId]!.every((item) => item.integrity?.sha256Match && item.pixelCheck?.pass && item.pixelCheck.sourcePass)).toBe(true)
    } finally {
      await restarted.close()
    }
  })

  it('keeps all inputs and copy when mixing A’s composition with C’s art direction', async () => {
    const { dir, sourceId, assets } = await project('mix', 4)
    const generated = await service.generateCandidates({ project: dir, pageId: sourceId, text: { headline: 'Build a better day', features: ['Notes', 'Activity'] } })
    const more = await service.generateCandidates({ project: dir, pageId: sourceId })
    const firstDirections = generated.candidates.map((option) => option.combo.artDirection)
    expect(more.candidates).toHaveLength(3)
    expect(more.candidates.every((option) => !firstDirections.includes(option.combo.artDirection))).toBe(true)
    const [a, , c] = generated.candidates
    const mixed = await service.manageCandidates({ project: dir, action: 'mix', mix: { from: [a!.pageId, c!.pageId], composition: a!.pageId, artDirection: c!.pageId, visualStyles: c!.pageId } })
    expect(mixed).toMatchObject({ requiresUserDecision: true, candidates: [{ combo: { composition: a!.combo.composition, artDirection: c!.combo.artDirection, visualStyles: c!.combo.visualStyles } }] })
    const [next] = (await service.openProject({ project: dir })).activeCandidateIds
    const page = (await service.load(dir)).project.pages.find((item) => item.id === next)!
    expect(page.preview?.candidate).toMatchObject({ sourcePageId: sourceId, copy: { headline: 'Build a better day', features: ['Notes', 'Activity'] } })
    expect(page.layers.filter((layer) => layer.type === 'device' || layer.type === 'image')).toHaveLength(assets.length)
    const decision = await service.manageCandidates({ project: dir, action: 'select', pageId: next!, by: 'ai', delegatedByUser: '你决定，我信任你的选择。' })
    expect(decision).toMatchObject({ requiresUserDecision: false, designDecisionSummary: { source: 'delegated', note: '你决定，我信任你的选择。' } })
  })

  it('reuses a confirmed visual system in fast mode and permits an explicit reopening in guided mode', async () => {
    const dir = path.join(tmpDir('fast-workflow'), 'project')
    const created = await service.createProject({ name: 'Fast design', directory: dir, width: 640, height: 640, workflowMode: 'fast', visualSystem: { direction: 'preset', styles: ['minimal'], status: 'confirmed', confirmation: 'Use minimal and build it directly.' } })
    expect(created).toMatchObject({ workflowMode: 'fast', requiresUserDecision: false })
    const opened = await service.openProject({ project: dir })
    expect(opened.visualSystem).toMatchObject({ styles: ['minimal'], status: 'confirmed' })
    expect(opened.nextActions).not.toContain('generate_candidates')
    await service.applyOperations({ project: dir, operations: [{ op: 'add_layer', pageId: created.pages[0]!.id, layer: { type: 'text', text: 'Ready', x: 80, y: 80, width: 400 } }] })
    await expect(service.exportDesign({ project: dir })).resolves.toMatchObject({ workflowStage: 'exported' })
    const guided = await service.setWorkflowMode({ project: dir, mode: 'guided', userRequest: 'Help me choose a new look.' })
    expect(guided).toMatchObject({ workflowMode: 'guided', requiresUserDecision: true, nextActions: ['clarify_key_preferences', 'generate_candidates'] })
  })
})
