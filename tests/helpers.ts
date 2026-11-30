import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig, loadLimits } from '../src/config.js'
import { newId } from '../src/engine/ids.js'
import { SCHEMA_VERSION, type Asset, type Project } from '../src/engine/schema.js'
import { DesignService } from '../src/service/design-service.js'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const FIXTURES = path.join(ROOT, 'tests', 'fixtures')
export const fixture = (name: string) => path.join(FIXTURES, name)
export const limits = loadLimits({})

export function tmpDir(label: string): string {
  const dir = path.join(ROOT, '.tmp', 'tests', `${label}-${newId('t', 6)}`)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function makeService(...roots: string[]): DesignService {
  return new DesignService(loadConfig(['--allow', path.join(ROOT, '.tmp'), '--allow', FIXTURES, ...roots.flatMap((root) => ['--allow', root])], {}))
}

export function emptyProject(assets: Asset[] = []): Project {
  return { schemaVersion: SCHEMA_VERSION, id: 'pr_test', name: 'Test', createdAt: '', updatedAt: '', revision: 0, brand: null, visualSystem: null, assets, pages: [], audit: [] }
}

export function fakeAsset(id: string, width: number, height: number, purpose: Asset['purpose'] = 'screenshot', enabled = true): Asset {
  return {
    id, name: `${id}.png`, file: `assets/${id}.png`, mime: 'image/png', width, height, aspectRatio: width / height, bytes: 1,
    sha256: '0'.repeat(64), purpose, protection: { enabled, grants: {} }, importedAt: '',
  }
}
