import http from 'node:http'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createMcpServer } from '../../src/mcp/server.js'
import { launchBrowser } from '../../src/renderer/browser.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { browserCommand } from '../../src/studio/open-browser.js'
import { StudioServer } from '../../src/studio/server.js'
import { fixture, makeService, tmpDir } from '../helpers.js'

const service = makeService()
const studio = new StudioServer(service)
let base = ''
let token = ''
let handle = ''
let cookie = ''
let csrf = ''
let dir = ''
let pageId = ''
let assetId = ''

type Res = { status: number; headers: http.IncomingHttpHeaders; body: string }
function request(method: string, url: string, headers: Record<string, string> = {}, body?: string): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(url, base), { method, headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    if (body) req.write(body)
    req.end()
  })
}
const rpc = (method: string, params: unknown, extra: Record<string, string> = {}) =>
  request('POST', `/rpc/${method}`, { Cookie: cookie, 'Content-Type': 'application/json', 'X-Shotluma-Csrf': csrf, Origin: base, ...extra }, JSON.stringify(params))

beforeAll(async () => {
  const created = await service.createProject({ name: 'studio', directory: path.join(tmpDir('studio'), 'project'), width: 1080, height: 1920 })
  dir = created.projectPath
  pageId = created.pages[0]!.id
  assetId = (await service.importAssets({ project: dir, assets: [{ path: fixture('phone-notes.png'), purpose: 'screenshot' }] })).assets[0]!.id
  await service.applyOperations({ project: dir, operations: [
    { op: 'add_layer', pageId, layer: { id: 'dev', type: 'device', assetId, x: 300, y: 600, width: 480 } },
    { op: 'add_layer', pageId, layer: { id: 'title', name: 'headline', type: 'text', text: 'Hello', x: 80, y: 120, width: 900 } },
  ] })
  const started = await studio.start({ project: dir, openBrowser: false })
  const url = new URL(started.url)
  base = `http://127.0.0.1:${started.port}`
  token = url.searchParams.get('token')!
  handle = started.handle!
})
afterAll(async () => { await studio.stop(); await service.close() })

describe('Studio security', () => {
  it('listens on loopback only and rejects foreign Host headers (DNS rebinding)', async () => {
    expect(studio.info()!.url.startsWith('http://127.0.0.1:')).toBe(true)
    expect((await request('GET', '/', { Host: 'evil.example' })).status).toBe(421)
    expect((await request('GET', '/', { Host: `attacker.test:${new URL(base).port}` })).status).toBe(421)
  })

  it('requires the one-time key and then an HttpOnly SameSite=Strict cookie', async () => {
    expect((await request('GET', '/auth?token=wrong')).status).toBe(403)
    expect((await request('GET', '/session')).status).toBe(401)
    expect((await request('GET', '/img/render?h=x&page=y')).status).toBe(401)
    const auth = await request('GET', `/auth?token=${token}&project=${handle}`)
    expect(auth.status).toBe(303)
    const set = String(auth.headers['set-cookie'])
    expect(set).toMatch(/HttpOnly/)
    expect(set).toMatch(/SameSite=Strict/)
    cookie = set.split(';')[0]!
    const session = await request('GET', '/session', { Cookie: cookie })
    expect(session.status).toBe(200)
    csrf = JSON.parse(session.body).csrf
    const page = await request('GET', '/', { Cookie: cookie })
    expect(page.headers['content-security-policy']).toMatch(/default-src 'none'; script-src 'self'/)
    expect(page.body).not.toMatch(/https?:\/\//) // no CDN or external resource
  })

  it('refuses cross-origin, cross-site and CSRF-less state changes', async () => {
    expect((await rpc('project.get', { handle }, { Origin: 'https://evil.example' })).status).toBe(403)
    expect((await rpc('project.get', { handle }, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403)
    expect((await rpc('project.get', { handle }, { 'X-Shotluma-Csrf': 'nope' })).status).toBe(403)
    expect((await rpc('project.get', { handle }, { 'Content-Type': 'text/plain' })).status).toBe(415)
    expect((await rpc('project.get', { handle })).status).toBe(200)
  })

  it('never opens folders outside the allowed directories and only knows registered handles', async () => {
    const outside = await rpc('projects.open', { path: path.parse(process.cwd()).root })
    expect(JSON.parse(outside.body).code).toBe('PATH_NOT_ALLOWED')
    expect(JSON.parse((await rpc('project.get', { handle: 'h_000000000000' })).body).code).toBe('UNKNOWN_PROJECT')
    expect((await request('GET', '/img/render?h=../../etc&page=x', { Cookie: cookie })).status).toBe(404)
    expect((await request('GET', '/../../package.json', { Cookie: cookie })).status).toBe(404)
  })

  it('accepts only the Studio edit set, with expectedRevision, recorded as the user', async () => {
    const state = JSON.parse((await rpc('project.get', { handle })).body).result
    const denied = [
      [{ op: 'add_layer', pageId, layer: { type: 'image', assetId, x: 0, y: 0, width: 10 } }],
      [{ op: 'update_layer', pageId, layerId: 'dev', patch: { rotation: 10 } }],
      [{ op: 'set_asset_protection', assetId, enabled: false, authorization: 'x x x' }],
    ]
    for (const operations of denied) expect(JSON.parse((await rpc('edit.apply', { handle, operations, expectedRevision: state.revision })).body).code).toBe('NOT_ALLOWED')
    expect(JSON.parse((await rpc('edit.apply', { handle, operations: [{ op: 'update_layer', pageId, layerId: 'title', patch: { text: 'Hi' } }] })).body).code).toBe('INVALID_INPUT')
    const ok = JSON.parse((await rpc('edit.apply', { handle, operations: [{ op: 'update_layer', pageId, layerId: 'title', patch: { text: 'Hi' } }], expectedRevision: state.revision })).body)
    expect(ok.ok).toBe(true)
    // A stale revision (the assistant saved meanwhile) is refused, never overwritten.
    await service.applyOperations({ project: dir, operations: [{ op: 'rename_project', name: 'renamed by AI' }] })
    expect(JSON.parse((await rpc('edit.apply', { handle, operations: [{ op: 'update_layer', pageId, layerId: 'title', patch: { text: 'Lost?' } }], expectedRevision: ok.result.revision })).body).code).toBe('REVISION_CONFLICT')
    const history = await service.manageHistory({ project: dir, action: 'list' }) as { entries: { actor: string; summary: string }[] }
    expect(history.entries.find((entry) => entry.summary.includes('Studio'))?.actor).toBe('user')
  })

  it('records screen display and permission choices separately and visibly to the assistant', async () => {
    const state = JSON.parse((await rpc('project.get', { handle })).body).result
    const saved = JSON.parse((await rpc('edit.apply', { handle, expectedRevision: state.revision, operations: [{ op: 'set_screen_display', scope: 'project', mode: 'rounded', source: 'ai' }] })).body)
    expect(saved.ok).toBe(true)
    let project = await service.openProject({ project: dir })
    expect(project.visualSystem?.screenDisplayPreference).toMatchObject({ mode: 'rounded', source: 'user' }) // Studio choices are always the user's
    expect(project.assets[0]!.grants).toEqual([])
    const granted = JSON.parse((await rpc('edit.apply', { handle, expectedRevision: saved.result.revision, operations: [{ op: 'set_asset_protection', assetId, grant: { effect: 'cornerRadius', authorization: 'cut the corners' } }] })).body)
    expect(granted.ok).toBe(true)
    project = await service.openProject({ project: dir })
    expect(project.assets[0]!.grants).toEqual(['cornerRadius'])
    const feedback = await service.getStudioFeedback({ project: dir })
    expect(feedback.items.map((item) => item.kind)).toEqual(['screen-display', 'authorize'])
  })

  it('serves renders and the display comparison through the hash-checked renderer', async () => {
    const revision = (await service.openProject({ project: dir })).revision
    const image = await request('GET', `/img/render?h=${handle}&page=${pageId}&w=200&rev=${revision}`, { Cookie: cookie })
    expect(image.status).toBe(200)
    expect(image.headers['content-type']).toBe('image/png')
    const preview = JSON.parse((await rpc('display.preview', { handle, pageId, layerId: 'dev' })).body).result
    expect(preview.panels.length).toBeGreaterThanOrEqual(4)
    expect((await request('GET', preview.panels[1].image, { Cookie: cookie })).status).toBe(200)
    const stale = await request('GET', `/img/render?h=${handle}&page=${pageId}&w=200&rev=${revision - 1}`, { Cookie: cookie })
    expect(JSON.parse(stale.body).code).toBe('REVISION_CONFLICT')
    expect((await request('GET', '/img/catalog/style/editorial', { Cookie: cookie })).headers['content-type']).toBe('image/jpeg')
  })

  it('stops cleanly', async () => {
    const extra = new StudioServer(service)
    await extra.start({ openBrowser: false })
    expect(await extra.stop()).toBe(true)
    expect(extra.running).toBe(false)
  })
})

describe('browser launcher', () => {
  const url = 'http://127.0.0.1:43123/auth?token=abc_DEF-123&project=h_abcdefghijkl'
  it('builds a shell-free command per platform', () => {
    expect(browserCommand(url, 'win32')).toEqual({ command: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] })
    expect(browserCommand(url, 'darwin')).toEqual({ command: 'open', args: [url] })
    expect(browserCommand(url, 'linux', { DISPLAY: ':0' })?.command).toMatch(/xdg-open|wslview/)
    expect(browserCommand(url, 'linux', { WSL_DISTRO_NAME: 'Ubuntu' })?.command).toBe('wslview')
  })
  it('refuses anything but a loopback Studio URL', () => {
    for (const bad of ['https://example.com', 'http://127.0.0.1:1/"; rm -rf /', 'file:///etc/passwd', 'http://localhost:1/']) expect(browserCommand(bad, 'darwin')).toBeNull()
  })
})

it('opens the bilingual comparison board, records a Studio choice and makes it readable to MCP after handoff', async () => {
  const design = await service.createProject({ directory: path.join(tmpDir('studio-workflow'), 'project'), name: 'Studio workflow', width: 1080, height: 1920, workflowMode: 'explore' })
  await service.importAssets({ project: design.projectPath, assets: ['phone-notes.png', 'phone-stats.png', 'phone-settings.png'].map((file) => ({ path: fixture(file), purpose: 'screenshot' })) })
  const round = await service.generateCandidates({ project: design.projectPath, pageId: design.pages[0]!.id, text: { headline: 'Find your focus' } })
  const selected = round.candidates[1]!
  const studio = new StudioServer(service, async () => ({ launched: false, status: 'failed', reason: 'Simulated browser launcher failure' }))
  const mcp = createMcpServer(service, studio)
  const client = new Client({ name: 'studio-workflow-test', version: '1' })
  const [transport, serverTransport] = InMemoryTransport.createLinkedPair()
  const { browser } = await launchBrowser()
  try {
    await mcp.connect(serverTransport)
    await client.connect(transport)
    const launched = await client.callTool({ name: 'open_studio', arguments: { project: design.projectPath } })
    const text = (launched.content as { type: string; text: string }[])[0]!.text
    const opened = JSON.parse(text)
    expect(opened).toMatchObject({ projectId: design.projectId, serviceStatus: 'listening', browserPageStatus: 'unverified', browser: { launched: false, status: 'failed' }, fallback: { manualUrl: expect.any(String), chat: expect.any(String) } })
    const [second, third] = await Promise.all([studio.start({ project: design.projectPath, openBrowser: false }), studio.start({ project: design.projectPath, openBrowser: false })])
    expect(second.url).toBe(opened.url)
    expect(third.handle).toBe(second.handle)
    const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1480, height: 980 } })
    const tab = await context.newPage()
    await tab.goto(opened.url)
    await tab.getByRole('region', { name: '比较方案' }).waitFor()
    expect(await tab.locator('.board-item').count()).toBe(3)
    for (const image of await tab.locator('.board-item img').all()) {
      await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalHeight)).toBe(960)
    }
    await tab.getByRole('button', { name: '查看更多风格' }).click()
    await tab.getByRole('button', { name: '视觉风格', exact: true }).click()
    await tab.getByRole('button', { name: '查看示例：编辑排版', exact: true }).click()
    await expect.poll(() => tab.locator('.catalog-large').evaluate((el: HTMLImageElement) => el.naturalHeight)).toBe(240)
    await tab.getByRole('button', { name: '关闭', exact: true }).click()
    await tab.getByRole('button', { name: '语言' }).click()
    await tab.getByRole('button', { name: /^Options/ }).click()
    await tab.locator('.board-item').nth(1).getByRole('button', { name: 'Confirm option' }).click()
    await tab.getByRole('dialog').getByRole('button', { name: 'Confirm option' }).click()
    await tab.getByRole('button', { name: 'Keep as formal design' }).waitFor()
    await tab.getByRole('button', { name: 'Continue with AI' }).click()
    await tab.getByRole('button', { name: 'Save and copy instructions' }).click()
    await tab.getByRole('dialog', { name: 'Saved for AI · return to chat' }).waitFor()
    const reply = await client.callTool({ name: 'get_studio_feedback', arguments: { project: design.projectPath } })
    const feedback = JSON.parse((reply.content as { text: string }[])[0]!.text)
    expect(feedback).toMatchObject({
      workflowStage: 'direction_confirmed', designDecisionSummary: { source: 'studio', pageId: selected.pageId, round: round.round },
      items: expect.arrayContaining([expect.objectContaining({ kind: 'select', author: 'user', pageId: selected.pageId, designRevision: feedback.designDecisionSummary.revision }), expect.objectContaining({ kind: 'continue' })]),
    })

    await tab.getByRole('button', { name: 'Close', exact: true }).click()
    await tab.getByRole('button', { name: 'Styles', exact: true }).click()
    await tab.getByRole('button', { name: 'Device layouts', exact: true }).click()
    await tab.getByRole('button', { name: 'View sample: Fan spread', exact: true }).click()
    for (const name of ['Safe alternative', 'With separate permission']) {
      await expect.poll(() => tab.getByRole('img', { name, exact: true }).evaluate((el: HTMLImageElement) => el.naturalHeight)).toBe(240)
    }
    await tab.getByRole('button', { name: 'Close', exact: true }).click()
    await tab.getByRole('checkbox', { name: 'Center hero', exact: true }).check()
    const main = await tab.getByRole('combobox', { name: 'Main screenshot' }).selectOption({ label: 'phone-stats.png' })
    await tab.getByRole('spinbutton', { name: 'Relative main size' }).fill('1.85')
    await tab.getByRole('spinbutton', { name: 'Screen gap (px)' }).fill('44')
    await tab.getByRole('button', { name: 'Preview selection' }).click()
    await tab.getByRole('region', { name: 'Compare options' }).waitFor()
    const latest = async () => {
      const { project } = await service.load(design.projectPath)
      return project.pages.find((page) => page.preview?.candidate?.round === project.workflow?.round)!
    }
    const arranged = await latest()
    expect(arranged.preview?.candidate?.combo).toMatchObject({
      artDirection: selected.combo.artDirection, visualStyles: selected.combo.visualStyles,
      deviceLayout: { id: 'center-hero', primaryAssetId: main[0], heroWeight: 1.85, gap: 44 },
    })
    await tab.getByRole('button', { name: 'Browse styles', exact: true }).click()
    await tab.getByRole('checkbox', { name: 'Minimal', exact: true }).check()
    await tab.getByRole('button', { name: 'Preview selection' }).click()
    await tab.getByRole('region', { name: 'Compare options' }).waitFor()
    const restyled = await latest()
    expect(restyled.preview?.candidate?.combo).toMatchObject({
      artDirection: selected.combo.artDirection, visualStyles: ['minimal'],
      deviceLayout: arranged.preview?.candidate?.combo.deviceLayout,
    })
    const screens = (page: typeof arranged) => page.layers.flatMap((layer) => layer.type === 'device' ? [{ asset: layer.assetId, x: layer.x, y: layer.y, width: layer.width }] : [])
    expect(screens(restyled)).toEqual(screens(arranged))
  } finally {
    await client.close()
    await mcp.close()
    await studio.stop()
    await browser.close()
  }
})
