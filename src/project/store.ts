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
import { Project, SCHEMA_VERSION, type Project as ProjectT } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { resolveInsideProject } from '../security/paths.js'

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

/** Atomic save: write a temp file next to design.json, then rename over it. */
export async function saveProject(dir: string, project: ProjectT): Promise<void> {
  const target = path.join(dir, DESIGN_FILE)
  const temp = path.join(dir, `.${DESIGN_FILE}.${process.pid}.${Date.now()}.tmp`)
  await fs.writeFile(temp, `${JSON.stringify(project, null, 2)}\n`, 'utf8')
  try {
    await fs.rename(temp, target)
  } catch (error) {
    await fs.rm(temp, { force: true })
    throw error
  }
}

/** Migrates older documents to the current schema. Version 1 is the first release. */
function migrate(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw
  const version = (raw as { schemaVersion?: unknown }).schemaVersion
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    throw new DesignError('SCHEMA_TOO_NEW', `design.json uses schema version ${version}; this server supports up to ${SCHEMA_VERSION}. Upgrade shotluma-design-mcp.`)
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
