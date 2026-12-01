import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { withProjectLock } from '../../src/project/lock.js'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
const other = makeService() // a second "process" (separate in-process queue), like Studio next to MCP
other.owner = 'studio'
afterAll(async () => { await service.close(); await other.close() })

async function project(label: string) {
  const created = await service.createProject({ name: label, directory: path.join(tmpDir(label), 'project'), width: 1080, height: 1920 })
  return { dir: created.projectPath, pageId: created.pages[0]!.id }
}
const color = async (dir: string) => ((await service.openProject({ project: dir })) as unknown as { revision: number }).revision
const background = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8')).pages[0].background.color

describe('version history', () => {
  it('undoes, redoes and restores as new revisions, never rewriting history', async () => {
    const { dir, pageId } = await project('history')
    for (const value of ['#111111', '#222222', '#333333']) await service.applyOperations({ project: dir, operations: [{ op: 'set_background', pageId, background: { type: 'solid', color: value } }] })
    expect(background(dir)).toBe('#333333')
    await service.manageHistory({ project: dir, action: 'undo' })
    expect(background(dir)).toBe('#222222')
    await service.manageHistory({ project: dir, action: 'undo', actor: 'user' })
    expect(background(dir)).toBe('#111111')
    await service.manageHistory({ project: dir, action: 'redo' })
    expect(background(dir)).toBe('#222222')
    const listed = await service.manageHistory({ project: dir, action: 'list' }) as { revision: number; canRedo: boolean; entries: { revision: number; kind: string; actor: string }[] }
    expect(listed.revision).toBe(6)
    expect(listed.canRedo).toBe(true)
    expect(listed.entries.map((entry) => entry.kind)).toEqual(['redo', 'undo', 'undo', 'edit', 'edit', 'edit', 'baseline'])
    expect(listed.entries[1]!.actor).toBe('user')
    await service.manageHistory({ project: dir, action: 'restore', revision: 0 })
    expect(background(dir)).toBe('#ffffff')
    // A new edit clears redo.
    await service.applyOperations({ project: dir, operations: [{ op: 'set_background', pageId, background: { type: 'solid', color: '#444444' } }] })
    await expect(service.manageHistory({ project: dir, action: 'redo' })).rejects.toMatchObject({ code: 'NOTHING_TO_REDO' })
    expect(await color(dir)).toBe(8)
  })

  it('does not roll permissions back: restoring a state the user no longer allows is refused', async () => {
    const { dir, pageId } = await project('history-grants')
    const assetId = (await service.importAssets({ project: dir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!.id
    await service.applyOperations({ project: dir, operations: [
      { op: 'set_asset_protection', assetId, grant: { effect: 'rotation', authorization: 'User: tilt it' } },
      { op: 'add_layer', pageId, layer: { id: 'dev', type: 'device', assetId, x: 300, y: 400, width: 400, rotation: 8 } },
    ] })
    const tilted = (await service.manageHistory({ project: dir, action: 'list' }) as { revision: number }).revision
    await service.applyOperations({ project: dir, operations: [{ op: 'update_layer', pageId, layerId: 'dev', patch: { rotation: 0 } }, { op: 'set_asset_protection', assetId, revoke: 'rotation' }] })
    await expect(service.manageHistory({ project: dir, action: 'restore', revision: tilted })).rejects.toMatchObject({ code: 'PROTECTION_VIOLATION' })
  })
})

describe('concurrency and crash recovery', () => {
  it('serialises two writers without losing updates and detects stale expectations', async () => {
    const { dir, pageId } = await project('race')
    const writes = Array.from({ length: 12 }, (_, i) => (i % 2 ? other : service).applyOperations({ project: dir, operations: [{ op: 'add_layer', pageId, layer: { type: 'shape', shape: 'rect', x: i * 10, y: 0, width: 5, height: 5 } }] }))
    await Promise.all(writes)
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'))
    expect(saved.pages[0].layers).toHaveLength(12)
    expect(saved.revision).toBe(12)
    await expect(other.applyOperations({ project: dir, expectedRevision: 3, operations: [{ op: 'rename_project', name: 'x' }] })).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  })

  it('replaces a lock left by a crashed process and sweeps interrupted temp files', async () => {
    const { dir, pageId } = await project('crash')
    fs.mkdirSync(path.join(dir, '.shotluma'), { recursive: true })
    fs.writeFileSync(path.join(dir, '.shotluma', 'lock'), JSON.stringify({ pid: 999999, host: os.hostname(), at: Date.now(), owner: 'crashed' }))
    const temp = path.join(dir, '.design.json.123.456.tmp')
    fs.writeFileSync(temp, '{"partial":')
    const old = new Date(Date.now() - 5 * 60_000)
    fs.utimesSync(temp, old, old)
    await service.applyOperations({ project: dir, operations: [{ op: 'set_background', pageId, background: { type: 'solid', color: '#abcdef' } }] })
    expect(background(dir)).toBe('#abcdef')
    expect(fs.existsSync(temp)).toBe(false)
    expect(fs.existsSync(path.join(dir, '.shotluma', 'lock'))).toBe(false)
  })

  it('waits for a lock held by a live process and reports PROJECT_BUSY if it is not released', async () => {
    const { dir } = await project('busy')
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore' })
    try {
      fs.mkdirSync(path.join(dir, '.shotluma'), { recursive: true })
      fs.writeFileSync(path.join(dir, '.shotluma', 'lock'), JSON.stringify({ pid: child.pid, host: os.hostname(), at: Date.now(), owner: 'studio' }))
      process.env['SHOTLUMA_LOCK_WAIT_MS'] = '300'
      await expect(withProjectLock(dir, 'test', async () => 1)).rejects.toMatchObject({ code: 'PROJECT_BUSY' })
    } finally {
      delete process.env['SHOTLUMA_LOCK_WAIT_MS']
      child.kill()
    }
  })
})

describe('Studio feedback and candidates', () => {
  it('persists the user\'s feedback, hands off and resolves; waits for new items', async () => {
    const { dir, pageId } = await project('feedback')
    const first = await other.addFeedback({ project: dir, author: 'user', kind: 'comment', text: 'Headline bigger please', pageId })
    const waiting = service.getStudioFeedback({ project: dir, since: first.collabRevision, waitSeconds: 10 })
    setTimeout(() => void other.handOffToAi({ project: dir }), 300)
    const read = await waiting
    expect(read.open).toBe(2)
    expect(read.handedOff).toBe(true)
    expect(read.items.map((item) => item.kind)).toEqual(['comment', 'continue'])
    await service.resolveStudioFeedback({ project: dir, items: read.items.map((item) => ({ id: item.id, status: 'resolved' as const, note: 'Done: headline 120px' })) })
    const after = await service.getStudioFeedback({ project: dir })
    expect(after.open).toBe(0)
    const all = await service.getStudioFeedback({ project: dir, status: 'all' })
    expect(all.items[0]!.resolution?.note).toBe('Done: headline 120px')
  })

  it('selects, mixes and promotes candidates; the choice is saved for later calls', async () => {
    const { dir, pageId } = await project('candidates')
    const assetId = (await service.importAssets({ project: dir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!.id
    await service.applyOperations({ project: dir, operations: [{ op: 'add_layer', pageId, layer: { type: 'device', assetId, x: 300, y: 600, width: 480 } }] })
    const round = await service.generateCandidates({ project: dir, pageId, combos: [{ artDirection: 'cinematic-hero' }, { artDirection: 'organic-art' }], text: { headline: 'Notes that find you' } })
    const [a, b] = round.candidates.map((c) => c['pageId'] as string)
    const mixed = await other.manageCandidates({ project: dir, action: 'mix', by: 'user', mix: { from: [a!, b!], composition: a!, artDirection: b! }, note: 'A layout, B mood' }) as unknown as { candidates: { pageId: string; combo: { composition: string; artDirection: string } }[] }
    expect(mixed.candidates[0]!.combo).toMatchObject({ composition: 'hero-center', artDirection: 'organic-art' })
    await other.manageCandidates({ project: dir, action: 'select', pageId: mixed.candidates[0]!.pageId, by: 'user', note: 'This one' })
    const listed = await service.manageCandidates({ project: dir, action: 'list' }) as { art: { artDirection: string; composition: string } }
    expect(listed.art).toMatchObject({ artDirection: 'organic-art', composition: 'hero-center' })
    const feedback = await service.getStudioFeedback({ project: dir })
    expect(feedback.items.map((item) => item.kind)).toEqual(['mix', 'select'])
    expect(feedback.selectedCandidates[0]!.pageId).toBe(mixed.candidates[0]!.pageId)
    await service.manageCandidates({ project: dir, action: 'promote', pageId: mixed.candidates[0]!.pageId, replaceSource: true })
    await service.manageCandidates({ project: dir, action: 'remove' })
    const opened = await service.openProject({ project: dir })
    expect(opened.pages.map((page) => page.id)).toEqual([mixed.candidates[0]!.pageId])
    expect(opened.pages[0]!.preview).toBeUndefined()
  })
})
