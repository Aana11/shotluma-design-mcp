/** Render catalog samples from the repository's fictional notes-app fixtures. */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { ART_DIRECTIONS, COMPOSITIONS, PRESENTATIONS, STYLE_AFFINITY } from '../src/art/catalog.js'
import type { ComboInput } from '../src/art/candidates.js'
import { loadConfig } from '../src/config.js'
import type { VisualStyleId } from '../src/engine/schema.js'
import { LAYOUT_STYLES, type LayoutStyle } from '../src/layout/layouts.js'
import { DesignService } from '../src/service/design-service.js'

const root = process.cwd()
const fixtures = path.join(root, 'tests', 'fixtures')
const out = path.join(root, 'src', 'style', 'thumbnails')
const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'shotluma-catalog-'))
const dir = path.join(workspace, 'catalog')
const service = new DesignService(loadConfig(['--allow', workspace, '--allow', fixtures]))
const text = { headline: 'Find your focus', subheadline: 'A home for what matters.' }

try {
  await fs.mkdir(out, { recursive: true })
  const result = await service.createProject({ name: 'Fictional Notes', directory: dir, width: 960, height: 1200 })
  const source = result.pages[0]!.id
  const imported = await service.importAssets({ project: dir, assets: ['phone-notes.png', 'phone-stats.png', 'phone-settings.png'].map((file) => ({ path: path.join(fixtures, file), purpose: 'screenshot' })) })
  const ids = imported.assets.map((asset) => asset.id)
  const save = async (name: string, pageId: string) => {
    const preview = await service.renderPreview({ project: dir, pageIds: [pageId], maxSide: 240 })
    const file = preview.result.previews[0]?.file
    if (!file) throw new Error(JSON.stringify(preview.result.previewFailures))
    await sharp(file).flatten({ background: '#f3f4f6' }).jpeg({ quality: 86 }).toFile(path.join(out, `${name}.jpg`))
  }
  const candidate = async (name: string, combo: ComboInput, assetIds = [ids[0]!]) => {
    const round = await service.generateCandidates({ project: dir, pageId: source, combos: [combo], assetIds, text: combo.presentation === 'feature-callout' ? { ...text, features: ['Today', 'Saved notes'] } : text })
    await save(name, round.candidates[0]!.pageId)
    await service.manageCandidates({ project: dir, action: 'remove', round: round.round })
  }
  for (const [id, [artDirection]] of Object.entries(STYLE_AFFINITY)) {
    await candidate(`style-${id}`, { artDirection: artDirection!, visualStyles: [id as VisualStyleId] })
  }
  for (const art of Object.values(ART_DIRECTIONS)) {
    await candidate(`art-${art.id}`, { artDirection: art.id }, art.defaultPresentation === 'card-stack' ? ids : undefined)
  }
  for (const { id } of Object.values(COMPOSITIONS)) {
    await candidate(`composition-${id}`, { artDirection: 'cinematic-hero', composition: id })
  }
  for (const { id } of Object.values(PRESENTATIONS)) {
    await candidate(`presentation-${id}`, { artDirection: id === 'feature-callout' ? 'feature-focus' : 'floating-layers', presentation: id }, id === 'card-stack' ? ids : id === 'device-pair' ? ids.slice(0, 2) : undefined)
  }
  for (const style of Object.keys(LAYOUT_STYLES) as LayoutStyle[]) {
    await service.generateLayout({ project: dir, pageId: source, assetIds: style === 'duo' ? ids.slice(0, 2) : ['multi', 'grid', 'stagger', 'tilted'].includes(style) ? ids : ids.slice(0, 1), style, text, variants: 1, apply: { variant: 1, mode: 'replace' } })
    await save(`layout-${style}`, source)
  }
} finally {
  await service.close()
  await fs.rm(workspace, { recursive: true, force: true })
}
