import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * package.json is the single source of truth for the version (see scripts/version-sync.mjs).
 * Found by walking up from this module, so it works from src/, dist/ and bundled dist/chunks/.
 */
function findPackageJson(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url))
  for (;;) {
    const candidate = path.join(dir, 'package.json')
    if (existsSync(candidate)) return candidate
    const parent = path.dirname(dir)
    if (parent === dir) throw new Error('package.json not found')
    dir = parent
  }
}

const pkg = JSON.parse(readFileSync(findPackageJson(), 'utf8')) as { name: string; version: string }

export const VERSION: string = pkg.version
export const PACKAGE_NAME: string = pkg.name
