/**
 * StudioController: every action the Studio UI can take, independent of the transport.
 *
 * The HTTP server (studio/server.ts) is one transport; a future MCP Apps host can call the same
 * methods. Everything goes through the shared DesignService (same schema, asset store, protection
 * policy, validation and export gate as the MCP tools). Projects are addressed by opaque handles
 * created only for folders inside the allowed directories. Edits are restricted to a small set of
 * operations, always carry expectedRevision, and are recorded with actor "user".
 */
import { listArtDirections } from '../art/catalog.js'
import { newId } from '../engine/ids.js'
import { SCREEN_DISPLAYS, type Page, type Project } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { displayPreviewSheet, previewScreenDisplay } from '../presentation/display-preview.js'
import { effectivePage, presentationReport, SCREEN_DISPLAY_GUIDE } from '../presentation/screen-display.js'
import type { DesignService } from '../service/design-service.js'
import { listVisualStyles } from '../style/visual-styles.js'
import { readIndex } from '../project/history.js'
import { readCollab } from '../collab/collab.js'

/** Operations the Studio may send. Everything else is done by the assistant. */
const STUDIO_OPS = new Set(['set_background', 'update_page', 'update_layer', 'set_screen_display', 'set_asset_protection', 'set_visual_system'])
const LAYER_PATCH_KEYS = new Set(['text', 'style', 'fill', 'stroke', 'opacity', 'visible', 'highlights', 'box', 'frameOptions'])

export type Binary = { type: 'image/png'; data: Buffer }

export class StudioController {
  private readonly handles = new Map<string, string>()
  private readonly renders = new Map<string, Buffer>()

  constructor(readonly service: DesignService) {}

  /** Registers a project folder (checked against the allowed directories) and returns its handle. */
  register(projectPath: string): string {
    const dir = this.service.resolveProjectDir(projectPath)
    for (const [handle, known] of this.handles) if (known === dir) return handle
    const handle = newId('h', 12)
    this.handles.set(handle, dir)
    return handle
  }

  dirOf(handle: unknown): string {
    const dir = typeof handle === 'string' ? this.handles.get(handle) : undefined
    if (!dir) throw new DesignError('UNKNOWN_PROJECT', 'Unknown project handle; open the project again.')
    return dir
  }

  handlesInfo() {
    return [...this.handles.entries()].map(([handle, dir]) => ({ handle, dir }))
  }

  async call(method: string, params: Record<string, unknown>): Promise<unknown> {
    const p = params
    switch (method) {
      case 'projects.list': return this.service.listProjects({})
      case 'projects.open': return { handle: this.register(String(p['path'] ?? '')) }
      case 'project.get': return this.projectState(this.dirOf(p['handle']))
      case 'catalog.get': return { art: listArtDirections({ detail: 'full' }), styles: listVisualStyles({ detail: 'summary' }), screenDisplay: SCREEN_DISPLAY_GUIDE }
      case 'edit.apply': return this.applyEdit(this.dirOf(p['handle']), p['operations'], p['expectedRevision'], String(p['summary'] ?? 'Edited in Studio'))
      case 'candidates.generate': {
        const combos = Array.isArray(p['combos']) ? p['combos'] : undefined
        if (typeof p['expectedRevision'] !== 'number') throw new DesignError('INVALID_INPUT', 'Studio candidate generation needs expectedRevision.')
        return this.service.generateCandidates({ project: this.dirOf(p['handle']), pageId: String(p['pageId']), ...(typeof p['basisPageId'] === 'string' ? { basisPageId: p['basisPageId'] } : {}), ...(combos ? { combos: combos as never } : {}), createdBy: 'studio', expectedRevision: p['expectedRevision'] })
      }
      case 'candidates.action': {
        const action = String(p['action'])
        if (!['select', 'reject', 'promote', 'mix', 'remove'].includes(action)) throw new DesignError('INVALID_INPUT', `Unknown candidate action ${action}.`)
        if (typeof p['expectedRevision'] !== 'number') throw new DesignError('INVALID_INPUT', 'Studio candidate actions need expectedRevision.')
        return this.service.manageCandidates({ project: this.dirOf(p['handle']), action: action as 'select', by: 'user', ...(p['pageId'] ? { pageId: String(p['pageId']) } : {}), ...(p['note'] ? { note: String(p['note']).slice(0, 600) } : {}), ...(p['mix'] ? { mix: p['mix'] as never } : {}), ...(typeof p['replaceSource'] === 'boolean' ? { replaceSource: p['replaceSource'] } : {}), ...(p['status'] ? { status: p['status'] as never } : {}), expectedRevision: p['expectedRevision'] }, 'studio')
      }
      case 'history.list': return this.service.manageHistory({ project: this.dirOf(p['handle']), action: 'list', limit: 100 })
      case 'history.action': {
        const action = String(p['action'])
        if (!['undo', 'redo', 'restore'].includes(action)) throw new DesignError('INVALID_INPUT', `Unknown history action ${action}.`)
        return this.service.manageHistory({ project: this.dirOf(p['handle']), action: action as 'undo', actor: 'user', ...(typeof p['revision'] === 'number' ? { revision: p['revision'] } : {}), ...(typeof p['expectedRevision'] === 'number' ? { expectedRevision: p['expectedRevision'] } : {}) })
      }
      case 'feedback.add': {
        const kind = String(p['kind'] ?? 'comment')
        if (!['comment', 'adjust'].includes(kind)) throw new DesignError('INVALID_INPUT', 'Studio comments use kind comment or adjust.')
        const text = String(p['text'] ?? '').trim()
        if (!text) throw new DesignError('INVALID_INPUT', 'Write a comment first.')
        return this.service.addFeedback({ project: this.dirOf(p['handle']), author: 'user', kind: kind as 'comment', text: text.slice(0, 4000), ...(p['pageId'] ? { pageId: String(p['pageId']) } : {}) })
      }
      case 'feedback.list': return this.service.getStudioFeedback({ project: this.dirOf(p['handle']), status: 'all' })
      case 'feedback.handoff': return this.service.handOffToAi({ project: this.dirOf(p['handle']), ...(p['note'] ? { note: String(p['note']).slice(0, 2000) } : {}) })
      case 'display.preview': {
        const dir = this.dirOf(p['handle'])
        const { project } = await this.service.load(dir)
        const preview = await previewScreenDisplay(this.service.renderer, dir, project, { pageId: String(p['pageId']), ...(p['layerId'] ? { layerId: String(p['layerId']) } : {}) })
        const key = `display:${dir}:${project.revision}:${preview.layerId}`
        preview.panels.forEach((panel, index) => this.cache(`${key}:${index}`, panel.png))
        this.cache(`${key}:sheet`, await displayPreviewSheet(preview))
        return { ...preview, panels: preview.panels.map(({ png: _png, ...panel }, index) => ({ ...panel, image: `/img/display?h=${encodeURIComponent(String(p['handle']))}&rev=${project.revision}&layer=${encodeURIComponent(preview.layerId)}&panel=${index}` })) }
      }
      case 'design.validate': {
        const dir = this.dirOf(p['handle'])
        return this.service.validateDesign({ project: dir, ...(Array.isArray(p['pageIds']) ? { pageIds: p['pageIds'] as string[] } : {}) })
      }
      case 'design.export': {
        const dir = this.dirOf(p['handle'])
        const result = await this.service.exportDesign({ project: dir, formats: ['png', 'zip'], ...(Array.isArray(p['pageIds']) ? { pageIds: p['pageIds'] as string[] } : {}) })
        await this.service.addFeedback({ project: dir, author: 'user', kind: 'comment', text: `Exported ${result.files.length} file(s) from Studio to ${result.outputDir}.`, status: 'acknowledged' })
        return result
      }
      default:
        throw new DesignError('UNKNOWN_METHOD', `Unknown Studio method ${method}.`)
    }
  }

  private cache(key: string, data: Buffer) {
    this.renders.set(key, data)
    if (this.renders.size > 160) this.renders.delete(this.renders.keys().next().value!)
  }

  async projectState(dir: string) {
    const opened = await this.service.openProject({ project: dir })
    const { project } = await this.service.load(dir)
    const history = await readIndex(dir)
    const collab = await readCollab(dir)
    return {
      ...opened,
      pages: project.pages.map((page) => this.pageState(project, page)),
      history: { entries: history.entries.length, canRedo: history.redo.length > 0 },
      collab: { revision: collab.revision, open: collab.feedback.filter((item) => item.author === 'user' && item.status === 'open').length },
    }
  }

  private pageState(project: Project, page: Page) {
    const drawn = effectivePage(project, page)
    const texts: { id: string; name?: string; text: string; color: string; fontSize: number }[] = []
    const layerColors: { id: string; fill?: string; frame?: string }[] = []
    const colors = new Map<string, number>()
    const count = (color: unknown) => { if (typeof color === 'string' && color !== 'transparent') colors.set(color, (colors.get(color) ?? 0) + 1) }
    const walk = (layers: Page['layers']) => {
      for (const layer of layers) {
        if (layer.type === 'group') walk(layer.children)
        if (layer.type === 'text') { texts.push({ id: layer.id, ...(layer.name ? { name: layer.name } : {}), text: layer.text, color: layer.style.color, fontSize: layer.style.fontSize }); count(layer.style.color) }
        if ((layer.type === 'shape' || layer.type === 'path') && typeof layer.fill === 'string') { count(layer.fill); layerColors.push({ id: layer.id, fill: layer.fill }) }
        if (layer.type === 'device') { count(layer.frameOptions.color); layerColors.push({ id: layer.id, frame: layer.frameOptions.color }) }
      }
    }
    walk(page.layers)
    if (page.background.type === 'solid') count(page.background.color)
    const devices: { id: string; assetId?: string }[] = []
    const visit = (layers: Page['layers']) => layers.forEach((layer) => { if (layer.type === 'group') visit(layer.children); if (layer.type === 'device') devices.push({ id: layer.id, ...(layer.assetId ? { assetId: layer.assetId } : {}) }) })
    visit(drawn.layers)
    return {
      id: page.id, name: page.name, width: page.width, height: page.height,
      background: page.background,
      preview: page.preview ?? null,
      screenDisplay: page.screenDisplay ?? null,
      texts,
      colors: [...colors.entries()].sort((a, b) => b[1] - a[1]).map(([color]) => color).slice(0, 12),
      devices,
      layerColors,
      presentation: presentationReport(project, page),
      layerCount: page.layers.length,
    }
  }

  private async applyEdit(dir: string, operations: unknown, expectedRevision: unknown, summary: string) {
    if (!Array.isArray(operations) || operations.length === 0 || operations.length > 200) throw new DesignError('INVALID_INPUT', 'operations must be a non-empty list (≤ 200).')
    if (typeof expectedRevision !== 'number') throw new DesignError('INVALID_INPUT', 'Studio edits need expectedRevision.')
    const safe = operations.map((raw) => {
      const op = raw as Record<string, unknown>
      if (!op || typeof op !== 'object' || !STUDIO_OPS.has(String(op['op']))) throw new DesignError('NOT_ALLOWED', `Studio cannot send operation ${String(op?.['op'])}.`)
      if (op['op'] === 'update_layer') {
        const patch = op['patch'] as Record<string, unknown> | undefined
        if (!patch || Object.keys(patch).some((key) => !LAYER_PATCH_KEYS.has(key))) throw new DesignError('NOT_ALLOWED', `Studio can change ${[...LAYER_PATCH_KEYS].join(', ')} of a layer.`)
      }
      if (op['op'] === 'update_page' && Object.keys(op).some((key) => !['op', 'pageId', 'name', 'background'].includes(key))) throw new DesignError('NOT_ALLOWED', 'Studio can rename a page or change its background.')
      if (op['op'] === 'set_screen_display') {
        if (op['mode'] !== null && !(SCREEN_DISPLAYS as readonly string[]).includes(String(op['mode']))) throw new DesignError('INVALID_INPUT', 'Unknown screen display.')
        return { ...op, source: 'user' }
      }
      if (op['op'] === 'set_visual_system') {
        const patch = op['patch'] as Record<string, unknown> | undefined
        if (!patch || Object.keys(patch).some((key) => key !== 'palette')) throw new DesignError('NOT_ALLOWED', 'Studio can only change the visual system palette.')
      }
      if (op['op'] === 'set_asset_protection') {
        if ('enabled' in op) throw new DesignError('NOT_ALLOWED', 'Protection itself can only be switched off by asking the assistant explicitly.')
        const grant = op['grant'] as { effect?: string; authorization?: string } | undefined
        if (grant) {
          const words = String(grant.authorization ?? '').trim()
          if (words.length < 3) throw new DesignError('AUTHORIZATION_REQUIRED', 'Describe what you allow (at least a few words).')
          return { op: 'set_asset_protection', assetId: op['assetId'], grant: { effect: grant.effect, authorization: `Granted by the user in ShotLuma Studio: ${words}`.slice(0, 500) } }
        }
        return { op: 'set_asset_protection', assetId: op['assetId'], revoke: op['revoke'] }
      }
      return op
    })
    const result = await this.service.applyOperations({ project: dir, operations: safe, expectedRevision, actor: 'user', summary: summary.slice(0, 300) })
    const grants = safe.filter((op) => op['op'] === 'set_asset_protection')
    if (grants.length > 0) await this.service.addFeedback({ project: dir, author: 'user', kind: 'authorize', text: grants.map((op) => (op['grant'] ? `Allowed ${(op['grant'] as { effect: string }).effect} on ${String(op['assetId'])}` : `Revoked ${String(op['revoke'])} on ${String(op['assetId'])}`)).join('; ') })
    const display = safe.filter((op) => op['op'] === 'set_screen_display')
    if (display.length > 0) await this.service.addFeedback({ project: dir, author: 'user', kind: 'screen-display', text: display.map((op) => `${String(op['scope'])}${op['pageId'] ? ` ${String(op['pageId'])}` : ''}${op['layerId'] ? `/${String(op['layerId'])}` : ''}: ${op['mode'] === null ? 'inherit' : String(op['mode'])}`).join('; ') })
    return { ok: true, revision: result.revision }
  }

  // ---- binary endpoints ---------------------------------------------------

  async renderPage(handle: string, pageId: string, width: number, revision?: number, expectedRevision?: number): Promise<Binary> {
    const dir = this.dirOf(handle)
    const source = revision !== undefined ? (await this.service.readRevision({ project: dir, revision })).project : (await this.service.load(dir)).project
    const current = revision !== undefined ? (await this.service.load(dir)).project : source
    if (expectedRevision !== undefined && expectedRevision !== current.revision) throw new DesignError('REVISION_CONFLICT', 'This preview is out of date. Reload the current design.', { currentRevision: current.revision })
    const project: Project = { ...source, assets: [...new Map([...source.assets, ...current.assets].map((asset) => [asset.id, asset])).values()] }
    const page = project.pages.find((item) => item.id === pageId)
    if (!page) throw new DesignError('PAGE_NOT_FOUND', `Page ${pageId} not found.`)
    const w = Math.max(64, Math.min(Math.round(width) || 480, Math.max(page.width, 64)))
    const candidateLimit = page.preview?.candidate ? this.service.config.limits.candidatePreviewMaxSide ?? 960 : Infinity
    const maxSide = Math.min(candidateLimit, Math.round(w / page.width * Math.max(page.width, page.height)))
    const key = `page:${dir}:${source.revision}:${current.revision}:${pageId}:${maxSide}`
    const hit = this.renders.get(key)
    if (hit) return { type: 'image/png', data: hit }
    const drawn = effectivePage(project, page)
    const render = await this.service.renderer.renderPage({ projectDir: dir, project, page: drawn, html: { mode: 'full' }, screenshot: true, measure: false, checkFonts: false, maxSide })
    const data = render.png!
    this.cache(key, data)
    return { type: 'image/png', data }
  }

  displayPanel(handle: string, revision: number, layerId: string, panel: string): Binary {
    const dir = this.dirOf(handle)
    const data = this.renders.get(`display:${dir}:${revision}:${layerId}:${panel}`)
    if (!data) throw new DesignError('NOT_FOUND', 'Preview expired; open the screen display comparison again.')
    return { type: 'image/png', data }
  }
}
