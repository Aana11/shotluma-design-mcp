import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { checkSvgSafety, detectFormat, sha256 } from '../../src/assets/inspect.js'
import { DesignError } from '../../src/errors.js'
import { PathGuard, resolveInsideProject } from '../../src/security/paths.js'
import { fixture, makeService, ROOT, tmpDir } from '../helpers.js'

const service = makeService()
afterAll(() => service.close())

const code = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(DesignError)
    return (error as DesignError).code
  }
  throw new Error('expected failure')
}

describe('path guard', () => {
  it('allows paths inside roots and rejects traversal and outside paths', () => {
    const root = tmpDir('guard')
    const guard = new PathGuard([root])
    expect(guard.resolve(path.join(root, 'a', 'b.png'), 'asset')).toContain('b.png')
    expect(guard.resolve('relative.png', 'asset')).toContain(path.basename(root))
    expect(() => guard.resolve(path.join(root, '..', 'escape.png'), 'asset')).toThrow(/outside the allowed/)
    expect(() => guard.resolve(path.resolve(ROOT, '..'), 'asset')).toThrow(/outside the allowed/)
    expect(() => guard.resolve('', 'asset')).toThrow()
    expect(() => guard.resolve('a\0b', 'asset')).toThrow()
  })

  it('rejects symbolic links that point outside the allowed roots', () => {
    const root = tmpDir('links')
    const outside = tmpDir('outside')
    fs.writeFileSync(path.join(outside, 'secret.png'), 'x')
    const link = path.join(root, 'link')
    try {
      fs.symlinkSync(outside, link, 'junction')
    } catch {
      return // platform without link permission
    }
    const guard = new PathGuard([root])
    expect(() => guard.resolve(path.join(link, 'secret.png'), 'asset')).toThrow(/outside the allowed/)
  })

  it('keeps project-internal references inside the project', () => {
    const dir = tmpDir('inside')
    expect(resolveInsideProject(dir, 'assets/a.png')).toContain('a.png')
    for (const bad of ['../x.png', 'assets/../../x.png', '/etc/passwd', 'C:\\Windows\\x', 'C:x', '']) {
      expect(() => resolveInsideProject(dir, bad)).toThrow(DesignError)
    }
  })
})

describe('asset formats', () => {
  it('detects formats from magic bytes', () => {
    expect(detectFormat(fs.readFileSync(fixture('phone-notes.png')))?.mime).toBe('image/png')
    expect(detectFormat(fs.readFileSync(fixture('phone-stats.jpg')))?.mime).toBe('image/jpeg')
    expect(detectFormat(fs.readFileSync(fixture('phone-settings.webp')))?.mime).toBe('image/webp')
    expect(detectFormat(fs.readFileSync(fixture('logo.svg')))?.mime).toBe('image/svg+xml')
    expect(detectFormat(Buffer.from('hello world'))).toBeNull()
  })

  it('rejects SVG with scripts, handlers or external references', () => {
    expect(checkSvgSafety(fs.readFileSync(fixture('logo.svg'), 'utf8'))).toEqual([])
    expect(checkSvgSafety(fs.readFileSync(fixture('unsafe.svg'), 'utf8')).length).toBeGreaterThan(0)
    expect(checkSvgSafety('<svg onload="x()"></svg>')).toContain('contains event handler attributes')
    expect(checkSvgSafety('<svg><style>@import url(http://x)</style></svg>').length).toBeGreaterThan(0)
  })
})

describe('import and project lifecycle', () => {
  it('imports byte-identical copies with metadata and never touches the source', async () => {
    const dir = tmpDir('import')
    const created = await service.createProject({ name: 'Import', directory: path.join(dir, 'proj'), width: 1080, height: 1920 })
    const sources = ['phone-notes.png', 'phone-stats.jpg', 'phone-settings.webp', 'logo.svg']
    const before = sources.map((name) => sha256(fs.readFileSync(fixture(name))))
    const result = await service.importAssets({
      project: created.projectPath,
      assets: [
        { path: fixture('phone-notes.png'), purpose: 'screenshot' },
        { path: fixture('phone-stats.jpg'), purpose: 'screenshot' },
        { path: fixture('phone-settings.webp'), purpose: 'screenshot' },
        { path: fixture('logo.svg'), purpose: 'logo' },
      ],
    })
    result.assets.forEach((asset, index) => {
      const copy = fs.readFileSync(path.join(created.projectPath, asset.file))
      expect(sha256(copy)).toBe(before[index])
      expect(asset.sha256).toBe(before[index])
      expect(asset.integrity.identical).toBe(true)
      expect(asset.protected).toBe(true)
      expect(Buffer.compare(copy, fs.readFileSync(fixture(sources[index]!)))).toBe(0)
    })
    expect(result.assets.map((asset) => [asset.width, asset.height, asset.mime])).toEqual([
      [1080, 2340, 'image/png'], [1080, 2340, 'image/jpeg'], [1080, 2340, 'image/webp'], [512, 512, 'image/svg+xml'],
    ])
    expect(JSON.stringify(result)).not.toMatch(/base64|data:image/)
    expect(sources.map((name) => sha256(fs.readFileSync(fixture(name))))).toEqual(before)
    // re-import deduplicates
    const again = await service.importAssets({ project: created.projectPath, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })
    expect(again.assets[0]!.deduplicated).toBe(true)
    expect(again.assets[0]!.id).toBe(result.assets[0]!.id)
  })

  it('refuses unsafe, mismatched, missing and out-of-root files without partial imports', async () => {
    const created = await service.createProject({ name: 'Bad', directory: path.join(tmpDir('bad'), 'proj') })
    expect(await code(service.importAssets({ project: created.projectPath, assets: [{ path: fixture('phone-notes.png'), purpose: 'image' }, { path: fixture('unsafe.svg'), purpose: 'decoration' }] }))).toBe('UNSAFE_SVG')
    expect(fs.readdirSync(path.join(created.projectPath, 'assets'))).toEqual([])
    expect(await code(service.importAssets({ project: created.projectPath, assets: [{ path: fixture('logo.png'), purpose: 'font' }] }))).toBe('PURPOSE_MISMATCH')
    expect(await code(service.importAssets({ project: created.projectPath, assets: [{ path: fixture('nope.png'), purpose: 'image' }] }))).toBe('ASSET_NOT_FOUND')
    expect(await code(service.importAssets({ project: created.projectPath, assets: [{ path: path.resolve(ROOT, 'package.json'), purpose: 'image' }] }))).toBe('PATH_NOT_ALLOWED')
    const opened = await service.openProject({ project: created.projectPath })
    expect(opened.assets).toEqual([])
  })

  it('saves, reloads, moves and reopens a project with relative asset paths', async () => {
    const dir = tmpDir('move')
    const created = await service.createProject({ name: 'Move', directory: path.join(dir, 'a'), pages: [{ id: 'p1', name: 'One', width: 1080, height: 1350 }, { id: 'p2', name: 'Two', width: 1920, height: 1080 }] })
    const imported = await service.importAssets({ project: created.projectPath, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })
    await service.applyOperations({ project: created.projectPath, operations: [{ op: 'add_layer', pageId: 'p1', layer: { id: 'dev', type: 'device', assetId: imported.assets[0]!.id, x: 300, y: 200, width: 400 } }] })
    const original = fs.readFileSync(path.join(created.projectPath, 'design.json'), 'utf8')
    const moved = path.join(dir, 'elsewhere', 'b')
    fs.mkdirSync(path.dirname(moved), { recursive: true })
    fs.renameSync(created.projectPath, moved)
    const reopened = await service.openProject({ project: moved })
    expect(reopened.recoverable).toBe(true)
    expect(reopened.pages.map((page) => [page.id, page.width, page.height, page.layers])).toEqual([['p1', 1080, 1350, 1], ['p2', 1920, 1080, 0]])
    expect(fs.readFileSync(path.join(moved, 'design.json'), 'utf8')).toBe(original)
    expect(original).not.toContain(dir) // no absolute paths stored
  })

  it('detects tampering with design.json and asset files', async () => {
    const created = await service.createProject({ name: 'Tamper', directory: path.join(tmpDir('tamper'), 'p'), width: 500, height: 500 })
    const imported = await service.importAssets({ project: created.projectPath, assets: [{ path: fixture('tiny-pattern.png'), purpose: 'screenshot' }] })
    fs.appendFileSync(path.join(created.projectPath, imported.assets[0]!.file), Buffer.from([0]))
    const opened = await service.openProject({ project: created.projectPath })
    expect(opened.recoverable).toBe(false)
    expect(opened.problems[0]!.code).toBe('ASSET_MODIFIED')
    const designFile = path.join(created.projectPath, 'design.json')
    const doc = JSON.parse(fs.readFileSync(designFile, 'utf8'))
    doc.assets[0].file = '../../outside.png'
    fs.writeFileSync(designFile, JSON.stringify(doc))
    expect(await code(service.openProject({ project: created.projectPath }))).toBe('INVALID_PROJECT_PATH')
    fs.writeFileSync(designFile, '{not json')
    expect(await code(service.openProject({ project: created.projectPath }))).toBe('PROJECT_CORRUPT')
  })

  it('keeps brand configuration per project', async () => {
    const dir = tmpDir('brand')
    const brandFile = path.join(dir, 'brand.json')
    fs.writeFileSync(brandFile, JSON.stringify({ name: 'Example Product', colors: { primary: '#2563EB', background: '#FFFFFF', text: '#171717' }, fonts: { heading: 'sans-serif' } }))
    const a = await service.createProject({ name: 'A', directory: path.join(dir, 'a'), width: 100, height: 100, brand: brandFile })
    const b = await service.createProject({ name: 'B', directory: path.join(dir, 'b'), width: 100, height: 100 })
    expect((await service.openProject({ project: a.projectPath })).brand?.name).toBe('Example Product')
    expect((await service.openProject({ project: b.projectPath })).brand).toBeNull()
    await service.applyOperations({ project: b.projectPath, operations: [{ op: 'set_brand', brand: { name: 'Other', colors: { primary: '#000000' } } }] })
    expect((await service.openProject({ project: a.projectPath })).brand?.name).toBe('Example Product')
    expect(await code(service.createProject({ name: 'C', directory: path.join(dir, 'c'), brand: { colors: { primary: 'url(x)' } } }))).toBe('INVALID_BRAND')
  })

  it('refuses to create a project over an existing one', async () => {
    const created = await service.createProject({ name: 'Once', directory: path.join(tmpDir('once'), 'p') })
    expect(await code(service.createProject({ name: 'Twice', directory: created.projectPath }))).toBe('PROJECT_EXISTS')
  })
})
