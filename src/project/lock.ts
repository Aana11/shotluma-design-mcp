/**
 * Cross-process project lock.
 *
 * The MCP server and a Studio started from another terminal can edit the same project. Every
 * load-modify-save cycle holds `.shotluma/lock` (created exclusively). A lock left behind by a
 * crashed process is detected (its process is gone, or it is older than STALE_MS) and replaced.
 * Combined with expectedRevision (optimistic concurrency) this prevents lost updates.
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { DesignError } from '../errors.js'
import { DESIGN_FILE, META_DIR } from './store.js'

const STALE_MS = 30_000
const waitMs = () => Number(process.env['SHOTLUMA_LOCK_WAIT_MS'] ?? 15_000)

type LockInfo = { pid: number; host: string; at: number; owner: string }

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

async function readLock(file: string): Promise<LockInfo | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as LockInfo
  } catch {
    return null
  }
}

/** Removes temp files an interrupted save left next to design.json or in .shotluma (older than a minute). */
async function sweepTemps(dir: string): Promise<void> {
  for (const folder of [dir, path.join(dir, META_DIR)]) {
    let names: string[]
    try {
      names = await fs.readdir(folder)
    } catch {
      continue
    }
    for (const name of names) {
      if (!name.startsWith('.') || !name.endsWith('.tmp')) continue
      const file = path.join(folder, name)
      const stat = await fs.stat(file).catch(() => null)
      if (stat && Date.now() - stat.mtimeMs > 60_000) await fs.rm(file, { force: true })
    }
  }
}

export async function withProjectLock<T>(dir: string, owner: string, task: () => Promise<T>): Promise<T> {
  const meta = path.join(dir, META_DIR)
  const file = path.join(meta, 'lock')
  try {
    await fs.access(path.join(dir, DESIGN_FILE))
    await fs.mkdir(meta, { recursive: true })
  } catch {
    return task() // not a project (yet): nothing to protect
  }
  const started = Date.now()
  const info: LockInfo = { pid: process.pid, host: os.hostname(), at: Date.now(), owner }
  for (let attempt = 0; ; attempt += 1) {
    try {
      const handle = await fs.open(file, 'wx')
      await handle.writeFile(JSON.stringify(info))
      await handle.close()
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      const held = await readLock(file)
      const stale = !held || Date.now() - held.at > STALE_MS || (held.host === os.hostname() && !alive(held.pid))
      if (stale) {
        await fs.rm(file, { force: true })
        continue
      }
      if (Date.now() - started > waitMs()) {
        throw new DesignError('PROJECT_BUSY', `The project is being saved by another process (${held.owner}, pid ${held.pid}). Try again in a moment.`)
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(200, 10 * 2 ** Math.min(attempt, 4))))
    }
  }
  try {
    await sweepTemps(dir)
    return await task()
  } finally {
    const held = await readLock(file)
    if (held && held.pid === process.pid && held.at === info.at) await fs.rm(file, { force: true })
  }
}
