import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio, mix, parseColor, withAlpha } from '../../src/engine/color.js'
import { applyOperations } from '../../src/engine/operations.js'
import { Layer } from '../../src/engine/schema.js'
import { DesignError } from '../../src/errors.js'
import { loadProject, saveProject } from '../../src/project/store.js'
import { requiredSchemaVersion } from '../../src/project/schema-version.js'
import { buildPageHtml } from '../../src/renderer/html.js'
import { emptyProject, fakeAsset, limits, tmpDir } from '../helpers.js'

const base = () => applyOperations(emptyProject([fakeAsset('as_shot', 1080, 2340)]), [{ op: 'add_page', page: { id: 'p1', width: 1080, height: 1920 } }], limits).project

const codeOf = (fn: () => unknown) => {
  try {
    fn()
  } catch (error) {
    const e = error as DesignError
    const details = Array.isArray(e.details) ? (e.details as { code?: string }[]).map((d) => d.code).filter(Boolean) : []
    return details.length > 0 ? details.join(',') : e.code
  }
  return 'none'
}

describe('v2 primitives: schema', () => {
  it('accepts path layers with safe path data only', () => {
    const ok = { id: 'p', type: 'path', x: 0, y: 0, width: 100, height: 100, d: 'M0 0 C 20 40, 60 -10, 100 50 Z', fill: '#ff0000' }
    expect(Layer.safeParse(ok).success).toBe(true)
    for (const d of ['M0 0 url(#x)', 'M0 0"/><script>', 'M0 0;fill:red', 'javascript:1']) {
      expect(Layer.safeParse({ ...ok, d }).success).toBe(false)
    }
  })

  it('keeps blend modes, masks and conic gradients to enumerated, typed values', () => {
    const shape = { id: 's', type: 'shape', shape: 'ellipse', x: 0, y: 0, width: 10, height: 10 }
    expect(Layer.safeParse({ ...shape, blendMode: 'screen', blur: 40, mask: { type: 'radial', stops: [{ at: 0, alpha: 1 }, { at: 1, alpha: 0 }] } }).success).toBe(true)
    expect(Layer.safeParse({ ...shape, blendMode: 'url(x)' }).success).toBe(false)
    expect(Layer.safeParse({ ...shape, fill: { type: 'conic', stops: [{ color: '#fff', at: 0 }, { color: '#000', at: 1 }] } }).success).toBe(true)
  })
})

describe('v2 primitives: protection', () => {
  const device = { id: 'dev', type: 'device', frame: 'phone', assetId: 'as_shot', x: 100, y: 100, width: 400 }
  it('refuses blend, blur or mask on a protected screenshot', () => {
    for (const effect of [{ blendMode: 'multiply' }, { blur: 2 }, { mask: { type: 'linear', stops: [{ at: 0, alpha: 1 }, { at: 1, alpha: 0 }] } }]) {
      expect(codeOf(() => applyOperations(base(), [{ op: 'add_layer', pageId: 'p1', layer: { ...device, ...effect } }], limits))).toBe('PROTECTED_EFFECT')
    }
  })

  it('refuses effects inherited from a parent group', () => {
    const group = { id: 'g', type: 'group', x: 0, y: 0, width: 600, height: 1200, blendMode: 'screen', children: [device] }
    expect(codeOf(() => applyOperations(base(), [{ op: 'add_layer', pageId: 'p1', layer: group }], limits))).toBe('PROTECTED_EFFECT')
  })

  it('allows effects on decoration next to the screenshot', () => {
    const result = applyOperations(base(), [
      { op: 'add_layer', pageId: 'p1', layer: { id: 'glow', type: 'shape', shape: 'ellipse', x: 0, y: 0, width: 900, height: 900, fill: '#7c5cff', blur: 120, blendMode: 'screen' } },
      { op: 'add_layer', pageId: 'p1', layer: device },
    ], limits)
    expect(result.project.pages[0]!.layers).toHaveLength(2)
  })
})

describe('v2 primitives: renderer HTML', () => {
  it('renders every new primitive inline without loading anything', () => {
    const project = applyOperations(base(), [
      { op: 'set_background', pageId: 'p1', background: { type: 'gradient', gradient: { type: 'conic', stops: [{ color: '#112233', at: 0 }, { color: '#334455', at: 1 }] }, pattern: { kind: 'grain', color: 'rgba(255,255,255,0.2)', size: 4 } } },
      { op: 'add_layer', pageId: 'p1', layer: { id: 'beam', type: 'path', x: 0, y: 0, width: 500, height: 800, d: 'M0 0L100 0L60 100L40 100Z', fill: { type: 'linear', angle: 180, stops: [{ color: '#ffffff', at: 0 }, { color: 'transparent', at: 1 }] }, blur: 30, blendMode: 'screen' } },
      { op: 'add_layer', pageId: 'p1', layer: { id: 'glass', type: 'shape', shape: 'rect', x: 600, y: 1300, width: 400, height: 300, fill: 'rgba(255,255,255,0.12)', backdropBlur: 24, shadows: [{ x: 0, y: 30, blur: 60, spread: 0, color: 'rgba(0,0,0,0.3)' }] } },
      { op: 'add_layer', pageId: 'p1', layer: { id: 'title', type: 'text', x: 60, y: 60, width: 900, text: 'Hello', style: { fontSize: 120, fill: { type: 'linear', angle: 90, stops: [{ color: '#ff0080', at: 0 }, { color: '#7928ca', at: 1 }] }, writingMode: 'vertical' }, mask: { type: 'linear', stops: [{ at: 0, alpha: 1 }, { at: 1, alpha: 0.2 }] } } },
    ], limits).project
    const html = buildPageHtml(project.pages[0]!, project.assets, { mode: 'full' })
    expect(html).toContain('conic-gradient(from 0deg at 50.00% 50.00%')
    expect(html).toContain('feTurbulence')
    expect(html).toContain('mix-blend-mode:screen')
    expect(html).toContain('filter:blur(30px)')
    expect(html).toContain('backdrop-filter:blur(24px)')
    expect(html).toContain('background-clip:text')
    expect(html).toContain('writing-mode:vertical-rl')
    expect(html).toContain('mask-image:linear-gradient(180deg')
    expect(html).not.toMatch(/url\((?!#)/) // only fragment references inside inline SVG
    expect(html).not.toMatch(/<script/i)
  })
})

describe('schema version on disk', () => {
  it('keeps v1 projects at v1, upgrades only when a v2 feature is used, and backs up the v1 file', async () => {
    const dir = tmpDir('schema-version')
    const v1 = base()
    expect(requiredSchemaVersion(v1)).toBe(1)
    fs.writeFileSync(path.join(dir, 'design.json'), JSON.stringify({ ...v1, schemaVersion: 1 }))
    const loaded = (await loadProject(dir, limits)).project
    await saveProject(dir, loaded)
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8')).schemaVersion).toBe(1)
    expect(fs.existsSync(path.join(dir, '.shotluma', 'backups'))).toBe(false)

    const upgraded = applyOperations(loaded, [{ op: 'add_layer', pageId: 'p1', layer: { type: 'path', x: 0, y: 0, width: 10, height: 10, d: 'M0 0L10 10' } }], limits).project
    expect(requiredSchemaVersion(upgraded)).toBe(2)
    await saveProject(dir, upgraded)
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8')).schemaVersion).toBe(2)
    const backups = fs.readdirSync(path.join(dir, '.shotluma', 'backups'))
    expect(backups).toHaveLength(1)
    expect(JSON.parse(fs.readFileSync(path.join(dir, '.shotluma', 'backups', backups[0]!), 'utf8')).schemaVersion).toBe(1)

    fs.writeFileSync(path.join(dir, 'design.json'), JSON.stringify({ ...v1, schemaVersion: 3 }))
    await expect(loadProject(dir, limits)).rejects.toMatchObject({ code: 'SCHEMA_TOO_NEW' })
  })
})

describe('color math', () => {
  it('parses, mixes and measures contrast', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255, 1])
    expect(parseColor('rgba(10,20,30,0.5)')).toEqual([10, 20, 30, 0.5])
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(withAlpha('#ff0000', 0.25)).toBe('rgba(255,0,0,0.25)')
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 0)
  })
})
