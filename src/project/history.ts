/**
 * Version history of a project: one snapshot per revision in .shotluma/history/.
 *
 * History is append-only: undo, redo and restore never rewrite or delete earlier revisions; they
 * save the content of an earlier revision as a NEW revision. Assets are immutable and never
 * deleted, so every snapshot stays renderable. Protection grants are deliberately not rolled
 * back: a restored design keeps the current asset records (permissions are the user's decisions,
 * not design state).
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { Project, type Project as ProjectT } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { META_DIR, writeJsonAtomic } from './store.js'

export const MAX_SNAPSHOTS = 200

export type Actor = 'ai' | 'user' | 'system'

export type HistoryEntry = {
  revision: number
  at: string
  actor: Actor
  kind: 'edit' | 'baseline' | 'undo' | 'redo' | 'restore'
  summary: string
  /** Revision this change was applied on top of. */
  parent?: number
  /** For undo/redo/restore: the revision whose content was restored. */
  restoredFrom?: number
}

export type HistoryIndex = { version: 1; entries: HistoryEntry[]; redo: number[] }

const dirOf = (projectDir: string) => path.join(projectDir, META_DIR, 'history')
const snapshotFile = (projectDir: string, revision: number) => path.join(dirOf(projectDir), `r${revision}.json`)

export async function readIndex(projectDir: string): Promise<HistoryIndex> {
  try {
    const raw = JSON.parse(await fs.readFile(path.join(dirOf(projectDir), 'index.json'), 'utf8')) as HistoryIndex
    if (raw.version === 1 && Array.isArray(raw.entries)) return { version: 1, entries: raw.entries, redo: Array.isArray(raw.redo) ? raw.redo : [] }
  } catch {
    // no history yet
  }
  return { version: 1, entries: [], redo: [] }
}

async function writeIndex(projectDir: string, index: HistoryIndex): Promise<void> {
  await fs.mkdir(dirOf(projectDir), { recursive: true })
  await writeJsonAtomic(path.join(dirOf(projectDir), 'index.json'), index)
}

async function writeSnapshot(projectDir: string, project: ProjectT): Promise<void> {
  await fs.mkdir(dirOf(projectDir), { recursive: true })
  await writeJsonAtomic(snapshotFile(projectDir, project.revision), project)
}

export async function readSnapshot(projectDir: string, revision: number): Promise<ProjectT> {
  let raw: unknown
  try {
    raw = JSON.parse(await fs.readFile(snapshotFile(projectDir, revision), 'utf8'))
  } catch {
    throw new DesignError('REVISION_NOT_FOUND', `No saved snapshot of revision ${revision}. manage_history {action:"list"} shows what is available.`)
  }
  const parsed = Project.safeParse(raw)
  if (!parsed.success) throw new DesignError('REVISION_NOT_FOUND', `Snapshot of revision ${revision} is unreadable.`)
  return parsed.data
}

/**
 * Records a saved revision. `before` is the project as it was before this change: when history
 * starts (older projects, first edit) it is stored as the baseline so the first change can be undone.
 */
export async function recordRevision(projectDir: string, before: ProjectT | null, after: ProjectT, info: { actor: Actor; summary: string; kind?: HistoryEntry['kind']; restoredFrom?: number; keepRedo?: boolean }): Promise<void> {
  const index = await readIndex(projectDir)
  if (before && !index.entries.some((entry) => entry.revision === before.revision)) {
    await writeSnapshot(projectDir, before)
    index.entries.push({ revision: before.revision, at: before.updatedAt, actor: 'system', kind: 'baseline', summary: 'State before history was recorded' })
  }
  await writeSnapshot(projectDir, after)
  index.entries = index.entries.filter((entry) => entry.revision !== after.revision)
  index.entries.push({
    revision: after.revision,
    at: after.updatedAt,
    actor: info.actor,
    kind: info.kind ?? 'edit',
    summary: info.summary.slice(0, 300),
    ...(before ? { parent: before.revision } : {}),
    ...(info.restoredFrom !== undefined ? { restoredFrom: info.restoredFrom } : {}),
  })
  if (!info.keepRedo) index.redo = []
  index.entries.sort((a, b) => a.revision - b.revision)
  while (index.entries.length > MAX_SNAPSHOTS) {
    const dropped = index.entries.shift()!
    await fs.rm(snapshotFile(projectDir, dropped.revision), { force: true })
  }
  await writeIndex(projectDir, index)
}

/** The revision whose content the given revision equals (restores point back to their source). */
export function stateOf(index: HistoryIndex, revision: number): number {
  let current = revision
  for (let guard = 0; guard < 1000; guard += 1) {
    const entry = index.entries.find((item) => item.revision === current)
    if (!entry || entry.restoredFrom === undefined) return current
    current = entry.restoredFrom
  }
  return current
}

/** Builds the project to save when restoring `snapshot` on top of `current`. */
export function restoredProject(current: ProjectT, snapshot: ProjectT, note: string): ProjectT {
  const assets = new Map(snapshot.assets.map((asset) => [asset.id, asset]))
  for (const asset of current.assets) assets.set(asset.id, asset)
  const now = new Date().toISOString()
  return {
    ...snapshot,
    id: current.id,
    createdAt: current.createdAt,
    assets: [...assets.values()],
    revision: current.revision + 1,
    updatedAt: now,
    audit: [...current.audit, { at: now, action: 'restore', detail: note.slice(0, 1000) }],
  }
}

export async function setRedo(projectDir: string, redo: number[]): Promise<void> {
  const index = await readIndex(projectDir)
  index.redo = redo
  await writeIndex(projectDir, index)
}
