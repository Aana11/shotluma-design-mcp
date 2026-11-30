import fs from 'node:fs/promises'
import path from 'node:path'
import type { Limits } from '../config.js'
import { newId } from '../engine/ids.js'
import { defaultProtection } from '../engine/protection.js'
import type { Asset, AssetPurpose, Project } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import type { PathGuard } from '../security/paths.js'
import { readAssetMetadata, sha256 } from './inspect.js'

export type ImportItem = {
  path: string
  purpose: AssetPurpose
  /** Override the default protection (screenshot/logo protected, others not). */
  protect?: boolean
  name?: string
  /** CSS family name for font assets (defaults to the file name). */
  fontFamily?: string
}

export type ImportReport = {
  asset: Asset
  deduplicated: boolean
  integrity: { sourceSha256Before: string; sourceSha256After: string; copySha256: string; identical: boolean }
}

const FAMILY_RE = /^[\p{L}\p{N} _.-]{1,120}$/u

/**
 * Copies files into project/assets byte-for-byte. Nothing is decoded and
 * re-encoded; the copy is hash-verified against the source before and after.
 * All files are validated first, so a bad file aborts the whole import.
 */
export async function importAssets(
  projectDir: string,
  project: Project,
  items: ImportItem[],
  guard: PathGuard,
  limits: Limits,
): Promise<ImportReport[]> {
  if (items.length === 0) throw new DesignError('INVALID_INPUT', 'No assets to import.')
  if (items.length > limits.maxAssetsPerImport) {
    throw new DesignError('TOO_MANY_ASSETS', `At most ${limits.maxAssetsPerImport} assets per import.`)
  }

  const prepared = []
  for (const item of items) {
    const source = guard.resolve(item.path, 'asset')
    const stat = await fs.stat(source).catch(() => null)
    if (!stat?.isFile()) throw new DesignError('ASSET_NOT_FOUND', `Asset file not found: ${item.path}`)
    if (stat.size > limits.maxAssetBytes) {
      throw new DesignError('ASSET_TOO_LARGE', `${path.basename(source)} is ${stat.size} bytes (limit ${limits.maxAssetBytes}).`)
    }
    const bytes = await fs.readFile(source)
    let meta
    try {
      meta = await readAssetMetadata(bytes, limits.maxAssetPixels)
    } catch (error) {
      if (error instanceof DesignError) throw new DesignError(error.code, `${path.basename(source)}: ${error.message}`)
      throw new DesignError('UNSUPPORTED_ASSET', `${path.basename(source)}: ${(error as Error).message}`)
    }
    const isFont = meta.mime.startsWith('font/')
    if (isFont !== (item.purpose === 'font')) {
      throw new DesignError('PURPOSE_MISMATCH', `${path.basename(source)} is ${isFont ? 'a font' : 'an image'} but purpose is "${item.purpose}".`)
    }
    let fontFamily: string | undefined
    if (isFont) {
      fontFamily = (item.fontFamily ?? path.basename(source, path.extname(source))).trim()
      if (!FAMILY_RE.test(fontFamily)) throw new DesignError('INVALID_INPUT', `Font family "${fontFamily}" may only contain letters, digits, spaces, ".", "_" and "-".`)
    }
    prepared.push({ item, source, bytes, meta, fontFamily })
  }

  const reports: ImportReport[] = []
  const written: string[] = []
  try {
    for (const { item, source, bytes, meta, fontFamily } of prepared) {
      const existing = project.assets.find((asset) => asset.sha256 === meta.sha256 && asset.purpose === item.purpose && !asset.replacedBy)
      if (existing) {
        reports.push({ asset: existing, deduplicated: true, integrity: { sourceSha256Before: meta.sha256, sourceSha256After: meta.sha256, copySha256: existing.sha256, identical: true } })
        continue
      }
      let id = newId('as')
      while (project.assets.some((asset) => asset.id === id)) id = newId('as')
      const file = `assets/${id}${meta.ext}`
      const target = path.join(projectDir, file)
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, bytes, { flag: 'wx' })
      written.push(target)
      const copySha = sha256(await fs.readFile(target))
      const sourceAfter = sha256(await fs.readFile(source))
      if (copySha !== meta.sha256 || sourceAfter !== meta.sha256) {
        throw new DesignError('INTEGRITY_FAILURE', `Copy of ${path.basename(source)} does not match the source (source changed during import?).`)
      }
      const brandStyle = project.brand?.style
      const brandDefault = item.purpose === 'screenshot' ? brandStyle?.screenshotProtection : item.purpose === 'logo' ? brandStyle?.logoProtection : undefined
      const asset: Asset = {
        id,
        name: item.name ?? path.basename(source),
        file,
        mime: meta.mime,
        width: meta.width,
        height: meta.height,
        aspectRatio: meta.height > 0 ? Math.round((meta.width / meta.height) * 1e6) / 1e6 : 0,
        bytes: meta.bytes,
        sha256: meta.sha256,
        purpose: item.purpose,
        protection: { enabled: item.protect ?? brandDefault ?? defaultProtection(item.purpose), grants: {} },
        ...(fontFamily ? { fontFamily } : {}),
        ...(meta.edges ? { edges: meta.edges } : {}),
        importedAt: new Date().toISOString(),
      }
      project.assets.push(asset)
      reports.push({ asset, deduplicated: false, integrity: { sourceSha256Before: meta.sha256, sourceSha256After: sourceAfter, copySha256: copySha, identical: true } })
    }
  } catch (error) {
    await Promise.all(written.map((file) => fs.rm(file, { force: true })))
    throw error
  }
  return reports
}
