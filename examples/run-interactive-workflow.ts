/**
 * Reproduce the portrait demo and capture the actual Studio comparison.
 * npx tsx examples/run-interactive-workflow.ts [output parent] [baseline dist/index.js]
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import type { Project } from '../src/engine/schema.js'
import { DesignService, loadConfig } from '../src/index.js'
import { launchBrowser } from '../src/renderer/browser.js'
import { StudioServer } from '../src/studio/server.js'

const root = process.cwd()
const fixtureDir = path.join(root, 'tests', 'fixtures')
const parent = path.resolve(process.argv[2] ?? path.join(root, '.tmp'))
await fs.mkdir(parent, { recursive: true })
const output = await fs.mkdtemp(path.join(parent, 'workflow-'))
const dir = path.join(output, 'project')
const config = () => loadConfig(['--allow', output, '--allow', fixtureDir])
const service = new DesignService(config())
const studio = new StudioServer(service)
const { browser } = await launchBrowser()

try {
  const project = await service.createProject({ name: 'Example Notes', directory: dir, width: 1080, height: 1920, workflowMode: 'explore' })
  const source = project.pages[0]!.id
  const imported = await service.importAssets({ project: dir, assets: ['phone-notes.png', 'phone-stats.png', 'phone-settings.png'].map((file) => ({ path: path.join(fixtureDir, file), purpose: 'screenshot' })) })
  const round = await service.generateCandidates({
    project: dir, pageId: source,
    text: { headline: 'Make room for ideas', subheadline: 'Keep your day in focus.' },
    rationales: ['An even row under a cinematic spotlight makes the screens easy to compare.', 'An editorial headline leads into one large interface and two supporting screens.', 'Alternating screen sizes and floating planes add depth to a quieter product story.'],
  })
  const request = { project: dir, pageIds: round.activeCandidateIds, comparisonSheet: true }
  const preview = (await service.renderPreview(request)).result
  if (!preview.comparisonSheet || preview.previews.length !== 3) throw new Error(JSON.stringify(preview.previewFailures))
  await sharp(preview.comparisonSheet.file).jpeg({ quality: 90 }).toFile(path.join(output, 'comparison.jpg'))
  for (const [i, option] of preview.previews.entries()) await fs.copyFile(option.file, path.join(output, `option-${'ABC'[i]}.png`))

  const baseline = process.argv[3] ? await import(pathToFileURL(path.resolve(process.argv[3])).href) as typeof import('../src/index.js') : undefined
  const measured: { path: string; firstMs: number; repeatedMs?: number }[] = []
  const warmed = async (design: DesignService) => {
    const project: Project = (await design.load(dir)).project
    // Time warmed Chromium, no candidate render and no candidate cache entry.
    await design.renderer.renderPage({ projectDir: dir, project, page: project.pages[0]!, screenshot: false, measure: false, checkFonts: false })
  }
  for (let i = 0; i < 5; i += 1) {
    if (baseline) {
      const legacy = new baseline.DesignService(baseline.loadConfig(['--allow', output]))
      try {
        await warmed(legacy)
        const start = performance.now()
        await legacy.renderPreview(request)
        measured.push({ path: '0.4.0 full-size preview', firstMs: Math.round(performance.now() - start) })
      } finally {
        await legacy.close()
      }
    }
    const current = new DesignService(config())
    try {
      await warmed(current)
      const start = performance.now()
      await current.renderPreview(request)
      const firstMs = Math.round(performance.now() - start)
      const repeated = performance.now()
      const cached = await current.renderPreview(request)
      if (cached.result.timingMs.cacheHits !== 3) throw new Error('Expected all three candidate renders in cache.')
      measured.push({ path: 'interactive 960px preview', firstMs, repeatedMs: Math.round(performance.now() - repeated) })
    } finally {
      await current.close()
    }
  }

  const started = await studio.start({ project: dir, openBrowser: false })
  const tab = await browser.newPage({ viewport: { width: 1570, height: 1024 }, locale: 'en-US', colorScheme: 'light' })
  await tab.goto(started.url)
  await tab.locator('.board-item img').last().waitFor()
  await tab.waitForFunction(() => Array.from(document.querySelectorAll<HTMLImageElement>('.board-item img')).every((img) => img.naturalHeight > 0))
  await tab.screenshot({ path: path.join(output, 'studio.jpg'), type: 'jpeg', quality: 87 })
  await tab.locator('.board-item').nth(1).getByRole('button', { name: 'Confirm option' }).click()
  await tab.getByRole('dialog').getByRole('button', { name: 'Confirm option' }).click()
  await tab.getByRole('button', { name: 'Keep as formal design' }).waitFor()
  await tab.getByRole('button', { name: 'Continue with AI' }).click()
  await tab.getByRole('button', { name: 'Save and copy instructions' }).click()
  await tab.getByRole('dialog', { name: 'Saved for AI · return to chat' }).waitFor()

  const feedback = await service.getStudioFeedback({ project: dir })
  const selected = round.candidates[1]!.pageId
  if (!feedback.selectedCandidates.some((item) => item.pageId === selected)) throw new Error('The accepted Studio choice was not found.')
  await service.manageCandidates({ project: dir, action: 'promote', pageId: selected, expectedRevision: feedback.designRevision })
  const loaded = (await service.load(dir)).project
  const page = loaded.pages.find((item) => item.id === selected)!
  const headline = page.layers.find((layer) => layer.name === 'headline')!
  const echo = page.layers.find((layer) => layer.name === 'outline echo')
  const accent = headline.type === 'text' ? headline.highlights?.[0]?.color : undefined
  await service.applyOperations({ project: dir, expectedRevision: loaded.revision, operations: [
    { op: 'update_layer', pageId: selected, layerId: headline.id, patch: { text: 'Make room for every idea', ...(accent ? { highlights: [{ text: 'idea', color: accent }] } : {}) } },
    ...(echo ? [{ op: 'update_layer', pageId: selected, layerId: echo.id, patch: { text: 'idea' } }] : []),
  ] })
  await service.resolveStudioFeedback({ project: dir, items: feedback.items.map((item) => ({ id: item.id, status: 'resolved', note: 'Kept option B and refined the headline.' })) })
  const validated = await service.validateDesign({ project: dir })
  if (!validated.exportReady) throw new Error(JSON.stringify(validated.issues))
  const exported = await service.exportDesign({ project: dir, formats: ['png', 'zip'] })
  await fs.copyFile(exported.files.find((file) => file.format === 'png')!.path, path.join(output, 'final.png'))
  await fs.writeFile(path.join(output, 'evidence.json'), JSON.stringify({
    timingsMs: { ...imported.timingMs, ...round.timingMs, ...preview.timingMs, ...exported.timingMs },
    measurements: measured, differences: round.differences, decision: exported.designDecisionSummary,
    assets: imported.assets.map((value) => value.sha256),
    screenPresentation: exported.screenPresentation, validation: validated.summary,
  }, null, 2))
  console.log(output)
} finally {
  await browser.close()
  await studio.stop()
  await service.close()
}
