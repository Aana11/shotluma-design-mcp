/**
 * Drives the built server (dist/cli.js) through a real stdio MCP client from the
 * official SDK: initialize → tools/list → full design loop → restart → reopen.
 * Run `npm run build` first (npm run test:integration does).
 */
import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import sharp from 'sharp'
import { afterEach, describe, expect, it } from 'vitest'
import { FIXTURES, ROOT, fixture, tmpDir } from '../helpers.js'

const CLI = path.join(ROOT, 'dist', 'cli.js')

type Session = { client: Client; stderr: string[]; errors: Error[]; close: () => Promise<void> }

async function connect(allowed: string[]): Promise<Session> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [CLI, ...allowed.flatMap((dir) => ['--allow', dir])],
    stderr: 'pipe',
    env: { ...process.env, SHOTLUMA_LOG_LEVEL: 'debug' } as Record<string, string>,
  })
  const stderr: string[] = []
  transport.stderr?.on('data', (chunk: Buffer) => stderr.push(chunk.toString('utf8')))
  const errors: Error[] = []
  transport.onerror = (error) => errors.push(error)
  const client = new Client({ name: 'shotluma-integration-test', version: '1.0.0' })
  client.onerror = (error) => errors.push(error)
  await client.connect(transport)
  return { client, stderr, errors, close: () => client.close() }
}

const call = async (session: Session, name: string, args: Record<string, unknown>) => {
  const result = await session.client.callTool({ name, arguments: args }) as { content: { type: string; text?: string; data?: string; mimeType?: string }[]; isError?: boolean }
  const text = result.content.find((item) => item.type === 'text')?.text ?? '{}'
  return { raw: result, json: JSON.parse(text) as Record<string, any>, isError: Boolean(result.isError) }
}

let open: Session[] = []
afterEach(async () => {
  for (const session of open) await session.close().catch(() => undefined)
  open = []
})

describe('MCP stdio server', () => {
  it('runs the full design loop and survives a restart', async () => {
    expect(fs.existsSync(CLI), 'run npm run build first').toBe(true)
    const work = tmpDir('mcp')
    const session = await connect([work, FIXTURES])
    open.push(session)

    expect(session.client.getServerVersion()?.name).toBe('shotluma-design-mcp')
    expect(session.client.getInstructions()).toContain('protected')
    expect(session.client.getInstructions()).toMatch(/explore by default/)
    const tools = await session.client.listTools()
    expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
      'apply_operations', 'close_studio', 'compose_series', 'create_project', 'delete_project', 'export_design', 'generate_candidates', 'generate_layout',
      'get_server_info', 'get_studio_feedback', 'get_studio_state', 'import_assets', 'inspect_design', 'list_art_directions', 'list_layout_styles',
      'list_projects', 'list_visual_styles', 'manage_candidates', 'manage_history', 'open_project', 'open_studio', 'preview_screen_display',
      'render_preview', 'resolve_studio_feedback', 'set_workflow_mode', 'validate_design',
    ])
    for (const tool of tools.tools) expect(tool.inputSchema.type).toBe('object')
    const resources = await session.client.listResources()
    expect(resources.resources.map((resource) => resource.uri)).toContain('shotluma://guidelines')
    const guide = await session.client.readResource({ uri: 'shotluma://guidelines' })
    expect(JSON.stringify(guide)).toContain('Series consistency')
    const thumbnail = await session.client.readResource({ uri: 'shotluma://catalog/style/editorial' })
    expect(thumbnail.contents[0]).toMatchObject({ mimeType: 'image/jpeg', blob: expect.stringMatching(/^\/9j/) })
    const devices = await call(session, 'list_art_directions', { detail: 'summary' })
    expect(devices.json.deviceLayouts).toHaveLength(12)
    const deviceImage = await session.client.readResource({ uri: 'shotluma://catalog/device/asymmetric' })
    expect(deviceImage.contents[0]).toMatchObject({ mimeType: 'image/jpeg', blob: expect.stringMatching(/^\/9j/) })
    const prompts = await session.client.listPrompts()
    expect(prompts.prompts.map((prompt) => prompt.name)).toContain('design_workflow')
    const flow = await session.client.getPrompt({ name: 'design_workflow', arguments: { request: 'Create a portrait promo with three screenshots.' } })
    expect(flow.messages[0]?.content).toMatchObject({ type: 'text', text: expect.stringContaining('explore by default') })

    const pkgVersion = (JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string }).version
    expect(session.client.getServerVersion()?.version).toBe(pkgVersion)
    const info = await call(session, 'get_server_info', {})
    expect(info.isError).toBe(false)
    expect(info.json['version']).toBe(pkgVersion)
    expect(info.json['projectSchemaVersion']).toBe(2)
    expect(info.json['readsProjectSchemaVersions']).toEqual([1, 2])
    expect(info.json['browser']['found']).toBe(true)

    const projectDir = path.join(work, 'promo')
    const created = await call(session, 'create_project', { name: 'Promo', directory: projectDir, width: 1080, height: 1920 })
    expect(created.isError).toBe(false)
    const pageId = created.json['pages'][0].id as string
    const imported = await call(session, 'import_assets', { project: created.json['projectId'], assets: [
      { path: fixture('phone-notes.png'), purpose: 'screenshot' },
      { path: fixture('phone-stats.png'), purpose: 'screenshot' },
      { path: fixture('logo.svg'), purpose: 'logo' },
    ] })
    expect(imported.isError).toBe(false)
    expect(JSON.stringify(imported.raw)).not.toMatch(/"type":"image"|base64/)
    const [notes, stats, logo] = imported.json['assets'].map((asset: { id: string }) => asset.id) as string[]

    const styles = await call(session, 'list_layout_styles', {})
    expect(Object.keys(styles.json)).toContain('styles')
    const visual = await call(session, 'list_visual_styles', { detail: 'summary' })
    expect(visual.json['styles'].map((style: { id: string }) => style.id)).toEqual(['minimal', 'premium', 'tech', 'playful', 'editorial', 'soft', 'bold'])
    expect(Object.keys(visual.json['directions'])).toEqual(['auto', 'custom', 'reference'])
    const saved = await call(session, 'apply_operations', { project: projectDir, operations: [
      { op: 'set_visual_system', visualSystem: { direction: 'auto', styles: ['soft'], status: 'confirmed', confirmation: 'User: "you decide"', palette: { background: '#f6f1ea', text: '#2b2622' } } },
    ] })
    expect(saved.isError).toBe(false)

    const layout = await call(session, 'generate_layout', { project: projectDir, pageId, assetIds: [notes, stats], logoAssetId: logo, style: 'duo', variants: 2, text: { headline: 'Every idea,\nkept', subheadline: 'Notes and stats in one calm place' } })
    expect(layout.json['variants']).toHaveLength(2)

    const applied = await call(session, 'apply_operations', { project: projectDir, operations: layout.json['variants'][1].operations })
    expect(applied.isError).toBe(false)
    const tweak = await call(session, 'apply_operations', { project: projectDir, operations: [
      { op: 'set_background', pageId, background: { type: 'gradient', gradient: { type: 'linear', angle: 170, stops: [{ color: '#f8fafc', at: 0 }, { color: '#dbeafe', at: 1 }] } } },
    ] })
    expect(tweak.json['revision']).toBeGreaterThan(applied.json['revision'])

    const rejected = await call(session, 'apply_operations', { project: projectDir, operations: [
      { op: 'set_background', pageId, background: { type: 'solid', color: '#000000' } },
      { op: 'add_layer', pageId, layer: { type: 'image', assetId: notes, x: 0, y: 0, width: 300, fit: 'fill', height: 100 } },
    ] })
    expect(rejected.isError).toBe(true)
    expect(rejected.json['code']).toBe('PROTECTION_VIOLATION')

    const preview = await call(session, 'render_preview', { project: projectDir })
    expect(preview.raw.content.some((item) => item.type === 'image')).toBe(false)
    const previewFile = preview.json['previews'][0].file as string
    expect((await sharp(previewFile).metadata()).width).toBe(1080)
    const layoutPreview = await call(session, 'render_preview', { project: projectDir, mode: 'layout', returnImage: 'layout' })
    expect(layoutPreview.raw.content.filter((item) => item.type === 'image')).toHaveLength(1)
    const noConsent = await call(session, 'render_preview', { project: projectDir, returnImage: 'full' })
    expect(noConsent.json['code']).toBe('CONSENT_REQUIRED')

    const inspected = await call(session, 'inspect_design', { project: projectDir })
    const layers = inspected.json['pages'][0].layers as { id: string; type: string; measured: boolean; asset?: { aspectPreserved: boolean } }[]
    expect(layers.some((layer) => layer.type === 'text' && layer.measured)).toBe(true)
    expect(layers.filter((layer) => layer.type === 'device').every((layer) => layer.asset?.aspectPreserved)).toBe(true)

    const validated = await call(session, 'validate_design', { project: projectDir })
    expect(validated.json['exportReady'], JSON.stringify(validated.json['issues'])).toBe(true)

    const exported = await call(session, 'export_design', { project: projectDir, formats: ['png', 'zip', 'project'] })
    expect(exported.isError, JSON.stringify(exported.json)).toBe(false)
    const files = exported.json['files'] as { path: string; format: string; width?: number; height?: number }[]
    expect(files.find((file) => file.format === 'png')).toMatchObject({ width: 1080, height: 1920 })
    for (const file of files) expect(fs.existsSync(file.path)).toBe(true)

    // stdout carried only protocol messages; logs went to stderr
    expect(session.errors).toEqual([])
    expect(session.stderr.join('')).toContain('ready on stdio')
    await session.close()
    open = []

    // restart and reopen
    const second = await connect([work, FIXTURES])
    open.push(second)
    const reopened = await call(second, 'open_project', { project: projectDir })
    expect(reopened.json['recoverable']).toBe(true)
    expect(reopened.json['pages'][0].layers).toBeGreaterThan(3)
    const reexported = await call(second, 'export_design', { project: projectDir })
    expect(reexported.isError).toBe(false)
    const copy = files.find((file) => file.format === 'project')!.path
    const fromCopy = await call(second, 'open_project', { project: copy })
    expect(fromCopy.json['recoverable']).toBe(true)
    const outside = await call(second, 'open_project', { project: path.resolve(ROOT, '..') })
    expect(outside.json['code']).toBe('PATH_NOT_ALLOWED')
    expect(second.errors).toEqual([])
  })

  it('runs the art-direction and collaboration loop without any UI', async () => {
    const work = tmpDir('mcp-collab')
    const session = await connect([work, FIXTURES])
    open.push(session)
    const created = await call(session, 'create_project', { name: 'Collab', directory: path.join(work, 'project'), width: 1080, height: 1920 })
    const projectDir = created.json['projectPath'] as string
    const pageId = created.json['pages'][0].id as string
    const imported = await call(session, 'import_assets', { project: projectDir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })
    const shot = imported.json['assets'][0].id as string
    await call(session, 'apply_operations', { project: projectDir, operations: [{ op: 'add_layer', pageId, layer: { type: 'device', assetId: shot, x: 300, y: 600, width: 480 } }] })

    const catalog = await call(session, 'list_art_directions', { detail: 'summary' })
    expect(catalog.json['artDirections']).toHaveLength(10)
    const round = await call(session, 'generate_candidates', { project: projectDir, pageId, text: { headline: 'Notes that find you' } })
    expect(round.isError, JSON.stringify(round.json)).toBe(false)
    const first = round.json['candidates'][0].pageId as string
    const duplicate = await call(session, 'generate_candidates', { project: projectDir, pageId, combos: [{ artDirection: 'organic-art' }, { artDirection: 'organic-art', visualStyles: ['bold'] }] })
    expect(duplicate.json['code']).toBe('CANDIDATES_NOT_DISTINCT')

    const display = await call(session, 'preview_screen_display', { project: projectDir, pageId })
    expect(fs.existsSync(display.json['sheet'])).toBe(true)
    const chosen = await call(session, 'apply_operations', { project: projectDir, operations: [{ op: 'set_screen_display', scope: 'project', mode: 'rectangle', source: 'user', reason: 'User: keep the original rectangle' }] })
    expect(chosen.isError).toBe(false)

    const selected = await call(session, 'manage_candidates', { project: projectDir, action: 'select', pageId: first, by: 'user', note: 'User: the first one' })
    expect(selected.isError, JSON.stringify(selected.json)).toBe(false)
    const feedback = await call(session, 'get_studio_feedback', { project: projectDir })
    expect(feedback.json['selectedCandidates'][0].pageId).toBe(first)
    const history = await call(session, 'manage_history', { project: projectDir, action: 'undo' })
    expect(history.isError).toBe(false)

    const studio = await call(session, 'open_studio', { project: projectDir, openBrowser: false })
    expect(studio.json['url']).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\?token=/)
    const state = await call(session, 'get_studio_state', { project: projectDir })
    expect(state.json['running']).toBe(true)
    expect((await call(session, 'close_studio', {})).json['stopped']).toBe(true)
    expect(session.errors).toEqual([])
  })
})
