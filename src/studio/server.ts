/**
 * ShotLuma Studio HTTP server: an optional local web workbench, started only on request
 * (CLI `studio` or the MCP tool open_studio) and stopped with its process or close_studio.
 *
 * Security model
 * - listens on 127.0.0.1 only, on a random free port;
 * - a random session token (in the opening URL) is exchanged once per browser for an HttpOnly,
 *   SameSite=Strict cookie; every request needs that cookie;
 * - Host must be 127.0.0.1:<port> or localhost:<port> (DNS rebinding);
 * - state-changing requests need a same-origin Origin (if sent), Sec-Fetch-Site same-origin (if
 *   sent), JSON content type and a per-session CSRF header;
 * - strict CSP, no external resources, no eval; static files come from a fixed in-memory set;
 * - projects are reached through handles created only for folders inside the allowed directories;
 *   assets are served only as renders through the hash-checked renderer.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DesignError } from '../errors.js'
import { log } from '../log.js'
import type { DesignService } from '../service/design-service.js'
import { DESIGN_FILE, META_DIR } from '../project/store.js'
import { StudioController } from './controller.js'
import { openBrowser, type BrowserLaunch } from './open-browser.js'
import { readCatalogThumbnail } from '../style/catalog-thumbnails.js'

type UiAssets = Record<string, { type: string; body: string }>

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
}
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const MAX_BODY = 1024 * 1024

/** UI bundle: dist/studio (built by scripts/bundle.mjs), else built in memory from src (development and tests). */
async function loadUi(): Promise<UiAssets> {
  const here = path.dirname(fileURLToPath(import.meta.url))
  for (const dir of [path.join(here, 'studio'), path.join(here, '..', 'studio'), path.join(here, '..', '..', 'dist', 'studio')]) {
    try {
      const read = (name: string) => fs.readFileSync(path.join(dir, name), 'utf8')
      return { '/': { type: 'text/html; charset=utf-8', body: read('index.html') }, '/app.js': { type: 'text/javascript; charset=utf-8', body: read('app.js') }, '/app.css': { type: 'text/css; charset=utf-8', body: read('app.css') } }
    } catch {
      // try the next location
    }
  }
  const ui = path.resolve(here, '..', '..', 'src', 'studio', 'ui')
  const { buildUi } = await import('./build-ui.js')
  return buildUi(ui)
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export type StudioInfo = { url: string; port: number; startedAt: string; projects: { handle: string; dir: string }[] }

export class StudioServer {
  readonly controller: StudioController
  private server: http.Server | null = null
  private port = 0
  private readonly token = randomBytes(24).toString('base64url')
  private readonly sessions = new Map<string, string>() // cookie → csrf
  private ui: UiAssets | null = null
  private startedAt = ''
  private starting: Promise<void> | null = null

  constructor(readonly service: DesignService, private readonly launchBrowser = openBrowser) {
    this.controller = new StudioController(service)
  }

  get running() { return this.server !== null }

  info(): StudioInfo | null {
    if (!this.server) return null
    return { url: this.openUrl(), port: this.port, startedAt: this.startedAt, projects: this.controller.handlesInfo() }
  }

  openUrl(handle?: string) {
    return `http://127.0.0.1:${this.port}/auth?token=${this.token}${handle ? `&project=${handle}` : ''}`
  }

  async start(options: { project?: string; openBrowser?: boolean } = {}): Promise<StudioInfo & { handle?: string; projectId?: string; browser: BrowserLaunch }> {
    const loaded = options.project ? await this.service.load(options.project) : undefined
    const handle = loaded ? this.controller.register(loaded.dir) : undefined
    if (!this.server) {
      this.starting ??= this.listen().finally(() => { this.starting = null })
      await this.starting
    }
    const url = this.openUrl(handle)
    const browser: BrowserLaunch = options.openBrowser === false || process.env['SHOTLUMA_STUDIO_NO_BROWSER'] === '1'
      ? { launched: false, status: 'not_requested', reason: 'Browser launch disabled for this call or by the environment.' }
      : await this.launchBrowser(url)
    return { ...this.info()!, url, ...(handle ? { handle } : {}), ...(loaded ? { projectId: loaded.project.id } : {}), browser }
  }

  private async listen() {
      this.ui = await loadUi()
      const server = http.createServer((req, res) => void this.handle(req, res))
      server.headersTimeout = 20_000
      server.requestTimeout = 120_000
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => resolve())
      })
      this.server = server
      this.port = (server.address() as { port: number }).port
      this.startedAt = new Date().toISOString()
      this.service.owner = 'mcp+studio'
      log('info', `Studio listening on 127.0.0.1:${this.port}`)
  }

  async stop(): Promise<boolean> {
    if (this.starting) await this.starting.catch(() => undefined)
    const server = this.server
    if (!server) return false
    this.server = null
    this.sessions.clear()
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    return true
  }

  // -------------------------------------------------------------------------

  private send(res: http.ServerResponse, status: number, type: string, body: string | Buffer, extra: Record<string, string> = {}) {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extra })
    res.end(body)
  }

  private json(res: http.ServerResponse, status: number, value: unknown) {
    this.send(res, status, 'application/json; charset=utf-8', JSON.stringify(value))
  }

  private cookieOf(req: http.IncomingMessage): string | undefined {
    const raw = req.headers.cookie ?? ''
    const match = /(?:^|;\s*)shotluma_studio=([A-Za-z0-9_-]{20,})/.exec(raw)
    return match?.[1]
  }

  private async readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      size += (chunk as Buffer).length
      if (size > MAX_BODY) throw new DesignError('BODY_TOO_LARGE', 'Request body too large.')
      chunks.push(chunk as Buffer)
    }
    if (size === 0) return {}
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new DesignError('INVALID_INPUT', 'Body must be a JSON object.')
    return parsed as Record<string, unknown>
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    try {
      const host = req.headers.host ?? ''
      if (host !== `127.0.0.1:${this.port}` && host !== `localhost:${this.port}`) return this.send(res, 421, 'text/plain', 'Misdirected request')
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${this.port}`)
      const method = req.method ?? 'GET'

      if (method === 'GET' && url.pathname === '/auth') {
        const token = url.searchParams.get('token') ?? ''
        if (!safeEqual(token, this.token)) return this.send(res, 403, 'text/plain', 'This Studio link is not valid. Ask your assistant for a new one (open_studio).')
        const session = randomBytes(24).toString('base64url')
        this.sessions.set(session, randomBytes(18).toString('base64url'))
        const project = url.searchParams.get('project')
        const target = project && /^h_[a-z0-9]{12}$/.test(project) ? `/#project=${project}` : '/'
        return this.send(res, 303, 'text/plain', '', { Location: target, 'Set-Cookie': `shotluma_studio=${session}; HttpOnly; SameSite=Strict; Path=/` })
      }

      const session = this.cookieOf(req)
      const csrf = session ? this.sessions.get(session) : undefined
      if (!session || !csrf) {
        return url.pathname === '/'
          ? this.send(res, 401, 'text/html; charset=utf-8', '<!doctype html><meta charset="utf-8"><title>ShotLuma Studio</title><p style="font:16px system-ui;margin:40px">Open Studio with the link your assistant gave you (it contains a one-time key).</p>', { 'Content-Security-Policy': CSP })
          : this.json(res, 401, { ok: false, code: 'UNAUTHENTICATED', message: 'Open Studio with the link from your assistant.' })
      }

      if (method === 'GET') {
        const asset = this.ui?.[url.pathname]
        if (asset) return this.send(res, 200, asset.type, asset.body, url.pathname === '/' ? { 'Content-Security-Policy': CSP } : {})
        const sample = /^\/img\/catalog\/([a-z]+)\/([a-z-]+)$/.exec(url.pathname)
        if (sample) {
          const jpg = await readCatalogThumbnail(sample[1]!, sample[2]!)
          if (jpg) return this.send(res, 200, 'image/jpeg', jpg, { 'Cache-Control': 'private, max-age=3600' })
        }
        if (url.pathname === '/session') return this.json(res, 200, { csrf, projects: this.controller.handlesInfo().map((item) => ({ handle: item.handle, name: path.basename(item.dir) })) })
        if (url.pathname === '/img/render') {
          const revision = url.searchParams.get('rev')
          const snapshot = url.searchParams.get('snapshot') === '1'
          const image = await this.controller.renderPage(url.searchParams.get('h') ?? '', url.searchParams.get('page') ?? '', Number(url.searchParams.get('w') ?? 480), snapshot && revision !== null ? Number(revision) : undefined, !snapshot && revision !== null ? Number(revision) : undefined)
          return this.send(res, 200, image.type, image.data, { 'Cache-Control': 'private, max-age=600' })
        }
        if (url.pathname === '/img/display') {
          const image = this.controller.displayPanel(url.searchParams.get('h') ?? '', Number(url.searchParams.get('rev')), url.searchParams.get('layer') ?? '', url.searchParams.get('panel') ?? '')
          return this.send(res, 200, image.type, image.data, { 'Cache-Control': 'private, max-age=600' })
        }
        if (url.pathname === '/events') return this.events(req, res, url.searchParams.get('h') ?? '')
        return this.json(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found.' })
      }

      if (method === 'POST' && url.pathname.startsWith('/rpc/')) {
        const origin = req.headers.origin
        if (origin !== undefined && origin !== `http://127.0.0.1:${this.port}` && origin !== `http://localhost:${this.port}`) return this.json(res, 403, { ok: false, code: 'BAD_ORIGIN', message: 'Cross-origin request refused.' })
        const site = req.headers['sec-fetch-site']
        if (site !== undefined && site !== 'same-origin') return this.json(res, 403, { ok: false, code: 'BAD_ORIGIN', message: 'Cross-site request refused.' })
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return this.json(res, 415, { ok: false, code: 'BAD_CONTENT_TYPE', message: 'JSON only.' })
        const header = req.headers['x-shotluma-csrf']
        if (typeof header !== 'string' || !safeEqual(header, csrf)) return this.json(res, 403, { ok: false, code: 'BAD_CSRF', message: 'Missing or wrong request key; reload Studio.' })
        const body = await this.readBody(req)
        const result = await this.controller.call(url.pathname.slice(5), body)
        return this.json(res, 200, { ok: true, result })
      }
      return this.json(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Not allowed.' })
    } catch (error) {
      if (res.headersSent) return res.end()
      if (error instanceof DesignError) return this.json(res, error.code === 'UNKNOWN_PROJECT' || error.code === 'NOT_FOUND' || error.code === 'PAGE_NOT_FOUND' ? 404 : 400, { ok: false, code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) })
      if (error instanceof SyntaxError) return this.json(res, 400, { ok: false, code: 'INVALID_JSON', message: 'Invalid JSON.' })
      log('error', 'Studio request failed', { error: (error as Error).message })
      return this.json(res, 500, { ok: false, code: 'INTERNAL_ERROR', message: (error as Error).message })
    }
  }

  /** Server-sent events: tells the page when the design or the feedback changed (any process). */
  private events(req: http.IncomingMessage, res: http.ServerResponse, handle: string) {
    const dir = this.controller.dirOf(handle)
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', ...SECURITY_HEADERS })
    const stamp = () => {
      const m = (file: string) => { try { return fs.statSync(file).mtimeMs } catch { return 0 } }
      return `${m(path.join(dir, DESIGN_FILE))}:${m(path.join(dir, META_DIR, 'collab.json'))}`
    }
    let last = stamp()
    res.write(`event: hello\ndata: {}\n\n`)
    const timer = setInterval(() => {
      const now = stamp()
      if (now !== last) {
        last = now
        res.write(`event: changed\ndata: {}\n\n`)
      } else res.write(': keep-alive\n\n')
    }, 1000)
    req.on('close', () => clearInterval(timer))
  }
}
