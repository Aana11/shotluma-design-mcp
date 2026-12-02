/** Generate real multi-screen acceptance renders and, optionally, the packaged catalog samples.
 * npx tsx examples/run-device-layouts.ts [output parent] [--catalog]
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { compareDeviceStructures } from '../src/art/candidates.js'
import { DEVICE_LAYOUT_IDS, type DeviceLayoutId } from '../src/engine/schema.js'
import { DesignService, loadConfig } from '../src/index.js'

const root = process.cwd()
const parent = path.resolve(process.argv.slice(2).find((item) => item !== '--catalog') ?? '.tmp')
await fs.mkdir(parent, { recursive: true })
const output = await fs.mkdtemp(path.join(parent, 'device-layouts-'))
const fixtures = path.join(root, 'tests', 'fixtures')
const thumbs = process.argv.includes('--catalog') ? path.join(root, 'src', 'style', 'thumbnails') : undefined
const service = new DesignService(loadConfig(['--allow', output, '--allow', fixtures]))
const copy = { headline: 'Keep your day in focus', subheadline: 'Notes, activity and settings at a glance.' }
const files = ['phone-notes.png', 'phone-stats.png', 'phone-settings.png']
const grants = { 'fan-spread': 'rotation', 'layered-stack': 'occlusion', isometric: 'perspective', 'feature-closeup': 'crop' } as const

async function contactSheet(cards: { id: string; file: string }[], width: number, height: number, name: string) {
  const columns = 4
  const gap = 15
  const tileWidth = 280
  const tileHeight = Math.round(tileWidth * height / width) + 33
  const composite = await Promise.all(cards.flatMap((card, i) => {
    const left = gap + i % columns * (tileWidth + gap)
    const top = gap + Math.floor(i / columns) * (tileHeight + gap)
    // Only labels use SVG. Each design below is the actual Chromium raster.
    const label = Buffer.from('<svg width="' + tileWidth + '" height="26"><text x="2" y="19" fill="#20242a" font-family="sans-serif" font-size="16" font-weight="600">' + card.id + '</text></svg>')
    return [
      Promise.resolve({ input: label, left, top }),
      sharp(card.file).resize({ width: tileWidth }).png().toBuffer().then((input) => ({ input, left, top: top + 28 })),
    ]
  }))
  await sharp({ create: { width: columns * (tileWidth + gap) + gap, height: Math.ceil(cards.length / columns) * (tileHeight + gap) + gap, channels: 3, background: '#edf0f3' } })
    .composite(composite).jpeg({ quality: 88 }).toFile(path.join(output, name))
}

try {
  const evidence = []
  const authorized = []
  for (const size of [{ width: 1080, height: 1920, name: 'portrait' }, { width: 1440, height: 1920, name: '3x4' }]) {
    const dir = path.join(output, size.name)
    const project = await service.createProject({ name: 'Fictional Notes ' + size.name, directory: dir, width: size.width, height: size.height })
    const imported = await service.importAssets({ project: dir, assets: files.map((name) => ({ path: path.join(fixtures, name), purpose: 'screenshot' })) })
    const layoutIds = size.name === 'portrait' ? DEVICE_LAYOUT_IDS : DEVICE_LAYOUT_IDS.slice(0, 8)
    const candidates = []
    for (const id of layoutIds) {
      const round = await service.generateCandidates({ project: dir, pageId: project.pages[0]!.id, text: copy, combos: [{ artDirection: 'typography-driven', visualStyles: ['editorial'], deviceLayout: { id } }] })
      candidates.push(round.candidates[0]!)
    }
    const pageIds = candidates.map((item) => item.pageId)
    const preview = (await service.renderPreview({ project: dir, pageIds, maxSide: 960 })).result
    if (preview.previews.length !== layoutIds.length) throw new Error(JSON.stringify(preview.previewFailures))
    const check = await service.validateDesign({ project: dir, pageIds })
    const findings = check.issues.filter((issue) => issue.severity === 'error' || /^TEXT_(OFF_CANVAS|OVERFLOW|OVERLAP)/.test(issue.code))
    const cards = []
    for (const [i, candidate] of candidates.entries()) {
      const id = layoutIds[i]!
      const file = preview.previews[i]!.file
      const screen = check.screenPresentation[candidate.pageId]!
      const report = candidate.deviceLayout!
      const row = {
        layout: id, topology: candidate.design.deviceStructure.topology, minimumPx: report.minScreenSide,
        effective: report.effective, missingPermissions: report.missingPermissions, findings: findings.filter((issue) => issue.pageId === candidate.pageId),
        delivered: screen.map((item) => item.assetId),
        hashAndIsolatedRender: screen.length === files.length && screen.every((shot) => shot.integrity?.sha256Match && shot.pixelCheck?.pass),
        geometry: candidate.design.deviceStructure,
      }
      cards.push({ id, file })
      if (thumbs && size.name === 'portrait') await sharp(file).resize({ height: 240 }).jpeg({ quality: 86 }).toFile(path.join(thumbs, 'device-' + id + '.jpg'))
      evidence.push({ size: size.name, ...row, expected: imported.assets.map((item) => item.id) })
    }
    await contactSheet(cards, size.width, size.height, 'devices-' + size.name + '.jpg')
    if (size.name === 'portrait') {
      await service.applyOperations({ project: dir, operations: imported.assets.flatMap(({ id }) => Object.values(grants).map((effect) => ({
        op: 'set_asset_protection', assetId: id, grant: { effect, authorization: 'Allowed for these fictional demo screenshots.' },
      }))) })
      const pages = []
      for (const [id, effect] of Object.entries(grants)) {
        const round = await service.generateCandidates({ project: dir, pageId: project.pages[0]!.id, text: copy, combos: [
          { artDirection: 'typography-driven', visualStyles: ['editorial'], deviceLayout: { id: id as DeviceLayoutId } },
        ] })
        const candidate = round.candidates[0]!
        if (!candidate.deviceLayout?.effects.includes(effect)) throw new Error('Expected actual ' + effect + ' in ' + id)
        pages.push({ id, pageId: candidate.pageId, effect })
      }
      const ids = pages.map((page) => page.pageId)
      const preview = (await service.renderPreview({ project: dir, pageIds: ids, maxSide: 960 })).result
      const validation = await service.validateDesign({ project: dir, pageIds: ids })
      if (!validation.exportReady || preview.previews.length !== pages.length) throw new Error(JSON.stringify(validation.issues))
      const cards = []
      for (const [i, { id, pageId, effect }] of pages.entries()) {
        const file = preview.previews[i]!.file
        cards.push({ id, file })
        authorized.push({ layout: id, effect, screenPresentation: validation.screenPresentation[pageId] })
        if (thumbs) await sharp(file).resize({ height: 240 }).jpeg({ quality: 86 }).toFile(path.join(thumbs, 'device-' + id + '-authorized.jpg'))
      }
      await contactSheet(cards, size.width, size.height, 'devices-authorized.jpg')
    }
  }
  const first = evidence.filter((item) => item.size === 'portrait').slice(0, 8)
  const pairs = first.flatMap((left, i) => first.slice(i + 1).map((right) => ({
    pair: [left.layout, right.layout], ...compareDeviceStructures(left.geometry, right.geometry),
  })))
  await fs.writeFile(path.join(output, 'evidence.json'), JSON.stringify({ layouts: evidence, safePairs: pairs, authorized }, null, 2))
  console.log(output)
  if (evidence.some((item) => item.findings.length || !item.hashAndIsolatedRender) || pairs.some((pair) => !pair.distinct)) {
    const failed = evidence.filter((item) => item.findings.length || !item.hashAndIsolatedRender)
    console.error(JSON.stringify({ failed, similar: pairs.filter((pair) => !pair.distinct) }, null, 2))
    process.exitCode = 1
  }
} finally {
  await service.close()
}
