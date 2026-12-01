/**
 * Local project storage.
 *
 * project/
 * ├── design.json   complete, re-editable design (schema-versioned)
 * ├── assets/       imported files, byte-identical to their sources
 * ├── previews/     render_preview output
 * └── exports/      export_design output
 *
 * All asset references in design.json are relative, so a project folder can be
 * moved or copied anywhere and reopened.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import type { Limits } from '../config.js'
import { assertConsistent } from '../engine/operations.js'
import { Project, SCHEMA_VERSION, SUPPORTED_SCHEMA_VERSIONS, type Project as ProjectT } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { resolveInsideProject } from '../security/paths.js'
import { requiredSchemaVersion } from './schema-version.js'

export const DESIGN_FILE = 'design.json'
export const PROJECT_DIRS = ['assets', 'previews', 'exports'] as const

export type LoadedProject = { dir: string; project: ProjectT }

export async function projectExists(dir: string): Promise<boolean> {
  try {
    await fs.access(path.join(dir, DESIGN_FILE))
    return true
  } catch {
    return false
  }
}

export async function initProjectDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true })
  for (const sub of PROJECT_DIRS) await fs.mkdir(path.join(dir, sub), { recursive: true })
}

/** Hidden per-project folder for engine bookkeeping (history, collaboration state, backups, lock). */
export const META_DIR = '.shotluma'

const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EACCES'])

/**
 * rename() with short retries: on Windows, replacing a file that another process
 * (a reader, an antivirus scanner, the Studio) has open fails transiently with EPERM/EBUSY.
 */
export async function renameWithRetry(from: string, to: string, attempts = 8): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fs.rename(from, to)
      return
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? ''
      if (!RETRYABLE.has(code) || attempt >= attempts) throw error
      await new Promise((resolve) => setTimeout(resolve, 25 * 2 ** Math.min(attempt, 5)))
    }
  }
}

/** Atomic write of any project-internal JSON file: temp file in the same folder, then rename. */
export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`)
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  try {
    await renameWithRetry(temp, file)
  } catch (error) {
    await fs.rm(temp, { force: true })
    throw error
  }
}

/** Schema version recorded in the design.json currently on disk (undefined if none/unreadable). */
async function versionOnDisk(target: string): Promise<number | undefined> {
  try {
    const raw = JSON.parse(await fs.readFile(target, 'utf8')) as { schemaVersion?: unknown }
    return typeof raw.schemaVersion === 'number' ? raw.schemaVersion : undefined
  } catch {
    return undefined
  }
}

/**
 * Atomic save. The schema version is the lowest one that can hold the project, so a project
 * that uses no v2 feature stays v1 (readable by 0.3.x). The first time a v1 file is upgraded
 * to v2 the original file is copied to .shotluma/backups/ before it is replaced.
 */
export async function saveProject(dir: string, project: ProjectT): Promise<void> {
  const target = path.join(dir, DESIGN_FILE)
  project.schemaVersion = requiredSchemaVersion(project)
  if (project.schemaVersion > 1 && (await versionOnDisk(target)) === 1) {
    const backups = path.join(dir, META_DIR, 'backups')
    await fs.mkdir(backups, { recursive: true })
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '')
    await fs.copyFile(target, path.join(backups, `design.v1-${stamp}.json`))
  }
  await writeJsonAtomic(target, project)
}

/** Migrates older documents to the current schema. v1 → v2 is an identity migration (v2 only adds optional fields). */
function migrate(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw
  const version = (raw as { schemaVersion?: unknown }).schemaVersion
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    throw new DesignError('SCHEMA_TOO_NEW', `design.json uses schema version ${version}; this server supports up to ${SCHEMA_VERSION}. Upgrade shotluma-design-mcp.`)
  }
  if (typeof version === 'number' && !(SUPPORTED_SCHEMA_VERSIONS as readonly number[]).includes(version)) {
    throw new DesignError('PROJECT_INVALID', `design.json has unsupported schema version ${version}.`)
  }
  return raw
}

export async function loadProject(dir: string, limits: Limits): Promise<LoadedProject> {
  let text: string
  try {
    text = await fs.readFile(path.join(dir, DESIGN_FILE), 'utf8')
  } catch {
    throw new DesignError('PROJECT_NOT_FOUND', `No ${DESIGN_FILE} in ${dir}.`)
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    throw new DesignError('PROJECT_CORRUPT', `${DESIGN_FILE} is not valid JSON: ${(error as Error).message}`)
  }
  const parsed = Project.safeParse(migrate(raw))
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 8).map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    throw new DesignError('PROJECT_INVALID', `${DESIGN_FILE} does not match the schema: ${issues.join('; ')}`, issues)
  }
  assertConsistent(parsed.data, limits)
  for (const asset of parsed.data.assets) resolveInsideProject(dir, asset.file)
  return { dir, project: parsed.data }
}
