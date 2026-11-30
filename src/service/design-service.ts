/**
 * DesignService is the transport-independent API of the design engine.
 * The MCP server, the CLI and tests all call it; nothing here knows about MCP.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import JSZip from 'jszip'
import sharp from 'sharp'
import type { ServerConfig } from '../config.js'
import { importAssets, type ImportItem } from '../assets/importer.js'
import { flattenLayers, layerSize, roundRect, protectedContentPolygon, boundsOf } from '../engine/geometry.js'
import { newId } from '../engine/ids.js'
import { applyOperations, assetLookup } from '../engine/operations.js'
import { effectiveScreenRadius, hasGrant, isProtected, layerAssetId } from '../engine/protection.js'
import { Brand, Page, SCHEMA_VERSION, type Layer, type Page as PageT, type Project } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { generateLayouts, LAYOUT_STYLES, type LayoutStyle } from '../layout/layouts.js'
import { Renderer, type RenderOutput } from '../renderer/renderer.js'
import { PathGuard } from '../security/paths.js'
import { DESIGN_FILE, initProjectDir, loadProject, projectExists, saveProject } from '../project/store.js'
import { checkFidelity, type FidelityReport } from '../validation/fidelity.js'
import { checkAssetFiles, integrityIssues, referencedAssetIds, validatePage, type Issue } from '../validation/validate.js'

export type PageSpec = { id?: string; name?: string; width: number; height: number; background?: Record<string, unknown> }

const summarizeIssues = (issues: Issue[]) => ({
  errors: issues.filter((issue) => issue.severity === 'error').length,
  warnings: issues.filter((issue) => issue.severity === 'warning').length,
  suggestions: issues.filter((issue) => issue.severity === 'suggestion').length,
  info: issues.filter((issue) => issue.severity === 'info').length,
})

const safeName = (value: string) => value.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page'
const timestamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')

export class DesignService {
  readonly guard: PathGuard
  readonly renderer: Renderer
  private readonly registry = new Map<string, string>()
  private readonly locks = new Map<string, Promise<unknown>>()

  constructor(readonly config: ServerConfig) {
    this.guard = new PathGuard(config.allowedRoots)
    this.renderer = new Renderer(config)
  }

  async close(): Promise<void> {
    await this.renderer.close()
  }

  // ---------------------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------------------

  /** Accepts a project id opened in this session or a project directory path. */
  resolveProjectDir(ref: string): string {
    const known = this.registry.get(ref)
    if (known) return known
    const dir = this.guard.resolve(ref, 'project')
    return path.basename(dir) === DESIGN_FILE ? path.dirname(dir) : dir
  }

  /** Serializes load-modify-save cycles per project. */
  private async withLock<T>(dir: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(dir) ?? Promise.resolve()
    const run = previous.catch(() => undefined).then(task)
    this.locks.set(dir, run.catch(() => undefined))
    return run
  }

  private async load(ref: string) {
    const dir = this.resolveProjectDir(ref)
    const loaded = await loadProject(dir, this.config.limits)
    this.registry.set(loaded.project.id, dir)
    return loaded
  }

  private pagesOf(project: Project, pageIds?: string[]): PageT[] {
    if (!pageIds || pageIds.length === 0) return project.pages
    return pageIds.map((id) => {
      const page = project.pages.find((candidate) => candidate.id === id)
      if (!page) throw new DesignError('PAGE_NOT_FOUND', `Page ${id} does not exist. Pages: ${project.pages.map((p) => p.id).join(', ')}.`)
      return page
    })
  }

  private pageSummary(project: Project, page: PageT) {
    let layers = 0
    const walk = (list: Layer[]) => list.forEach((layer) => { layers += 1; if (layer.type === 'group') walk(layer.children) })
    walk(page.layers)
    return { id: page.id, name: page.name, width: page.width, height: page.height, background: page.background.type, layers }
  }

  private assetSummary(asset: Project['assets'][number]) {
    return {
      id: asset.id,
      name: asset.name,
      purpose: asset.purpose,
      file: asset.file,
      mime: asset.mime,
      width: asset.width,
      height: asset.height,
      aspectRatio: asset.aspectRatio,
      bytes: asset.bytes,
      sha256: asset.sha256,
      protected: asset.protection.enabled,
      grants: Object.keys(asset.protection.grants),
      ...(asset.fontFamily ? { fontFamily: asset.fontFamily } : {}),
      ...(asset.replacedBy ? { replacedBy: asset.replacedBy } : {}),
    }
  }

  private async loadBrand(brand: unknown): Promise<Project['brand']> {
    if (brand === undefined || brand === null) return null
    let raw: unknown = brand
    if (typeof brand === 'string') {
      const file = this.guard.resolve(brand, 'brand file')
      try {
        raw = JSON.parse(await fs.readFile(file, 'utf8'))
      } catch (error) {
        throw new DesignError('INVALID_BRAND', `Could not read brand file ${brand}: ${(error as Error).message}`)
      }
    }
    const parsed = Brand.safeParse(raw)
    if (!parsed.success) throw new DesignError('INVALID_BRAND', `Brand configuration is invalid: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
    return parsed.data
  }

  // ---------------------------------------------------------------------------
  // 1. create_project
  // ---------------------------------------------------------------------------

  async createProject(input: { name: string; directory: string; width?: number; height?: number; pages?: PageSpec[]; brand?: unknown }) {
    const dir = this.guard.resolve(input.directory, 'project')
    if (await projectExists(dir)) throw new DesignError('PROJECT_EXISTS', `${dir} already contains a ${DESIGN_FILE}. Use open_project.`)
    const brand = await this.loadBrand(input.brand)
    const specs: PageSpec[] = input.pages && input.pages.length > 0
      ? input.pages
      : input.width && input.height ? [{ name: 'Page 1', width: input.width, height: input.height }] : []
    const nowIso = new Date().toISOString()
    let project: Project = {
      schemaVersion: SCHEMA_VERSION,
      id: newId('pr'),
      name: input.name,
      createdAt: nowIso,
      updatedAt: nowIso,
      revision: 0,
      brand,
      assets: [],
      pages: [],
      audit: [{ at: nowIso, action: 'create_project', detail: brand ? 'with brand configuration' : 'no brand configuration' }],
    }
    if (specs.length > 0) {
      const operations = specs.map((spec) => ({ op: 'add_page', page: spec }))
      project = applyOperations(project, operations, this.config.limits).project
      project.revision = 0
    }
    await initProjectDir(dir)
    await saveProject(dir, project)
    this.registry.set(project.id, dir)
    return {
      projectId: project.id,
      projectPath: dir,
      designFile: path.join(dir, DESIGN_FILE),
      pages: project.pages.map((page) => this.pageSummary(project, page)),
      brand: project.brand,
      next: 'import_assets → generate_layout or apply_operations → render_preview. Read shotluma://guidelines for the design guide.',
    }
  }

  // ---------------------------------------------------------------------------
  // 2. open_project
  // ---------------------------------------------------------------------------

  async openProject(input: { project: string }) {
    const { dir, project } = await this.load(input.project)
    const integrity = await checkAssetFiles(dir, project)
    const problems = integrityIssues(integrity)
    return {
      projectId: project.id,
      projectPath: dir,
      name: project.name,
      schemaVersion: project.schemaVersion,
      revision: project.revision,
      updatedAt: project.updatedAt,
      brand: project.brand,
      pages: project.pages.map((page) => this.pageSummary(project, page)),
      assets: project.assets.map((asset) => ({ ...this.assetSummary(asset), integrity: integrity.find((item) => item.assetId === asset.id) })),
      recoverable: problems.length === 0,
      problems,
    }
  }

  // ---------------------------------------------------------------------------
  // 3. import_assets
  // ---------------------------------------------------------------------------

  async importAssets(input: { project: string; assets: ImportItem[] }) {
    const dir = this.resolveProjectDir(input.project)
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      const reports = await importAssets(dir, project, input.assets, this.guard, this.config.limits)
      project.revision += 1
      project.updatedAt = new Date().toISOString()
      project.audit.push({ at: project.updatedAt, action: 'import_assets', detail: reports.map((report) => `${report.asset.id}${report.deduplicated ? ' (existing)' : ''}`).join(', ') })
      await saveProject(dir, project)
      return {
        projectId: project.id,
        revision: project.revision,
        assets: reports.map((report) => ({ ...this.assetSummary(report.asset), deduplicated: report.deduplicated, integrity: report.integrity })),
        note: 'Files were copied byte-for-byte into the project (no re-encoding). Image bytes are not returned.',
      }
    })
  }

  // ---------------------------------------------------------------------------
  // 4. list_layout_styles
  // ---------------------------------------------------------------------------

  listLayoutStyles() {
    return {
      styles: Object.entries(LAYOUT_STYLES).map(([id, info]) => ({ id, ...info })),
      frames: {
        none: 'Screenshot only (optional shadow/corner radius).',
        thin: 'Hairline bezel around the screen.',
        phone: 'Generic phone body with side buttons.',
        tablet: 'Generic tablet body.',
        laptop: 'Screen lid plus keyboard base.',
        browser: 'Browser window with toolbar and address pill.',
        window: 'Desktop app window with title bar.',
      },
      notes: [
        'Styles are optional starting points. apply_operations can create any composition without them.',
        'Device screens always take the screenshot\'s own aspect ratio; frames never force a ratio.',
        'Tilted/overlapping arrangements need the user\'s rotation/occlusion grant on protected screenshots.',
      ],
    }
  }

  // ---------------------------------------------------------------------------
  // 5. generate_layout
  // ---------------------------------------------------------------------------

  async generateLayout(input: {
    project?: string
    pageId?: string
    width?: number
    height?: number
    assetIds: string[]
    logoAssetId?: string
    style?: LayoutStyle | 'auto'
    variants?: number
    margin?: number
    textArea?: 'auto' | 'top' | 'bottom' | 'left' | 'right' | 'none'
    text?: { headline?: string; subheadline?: string }
    frame?: string
    frameColor?: string
    brand?: unknown
    apply?: { variant: number; mode: 'replace' | 'append' }
  }) {
    let project: Project | undefined
    let dir: string | undefined
    if (input.project) ({ dir, project } = await this.load(input.project))
    const page = project && input.pageId ? this.pagesOf(project, [input.pageId])[0] : undefined
    const width = input.width ?? page?.width
    const height = input.height ?? page?.height
    if (!width || !height) throw new DesignError('INVALID_INPUT', 'Provide width/height, or project + pageId to use that page\'s canvas.')
    const lookup = project ? assetLookup(project) : () => undefined
    const toItem = (id: string) => {
      const asset = lookup(id)
      if (!asset) throw new DesignError('ASSET_NOT_FOUND', `Asset ${id} is not in the project${project ? '' : ' (pass "project" so assets can be resolved)'}.`)
      return { assetId: id, aspect: asset.width / Math.max(1, asset.height), asset }
    }
    const items = input.assetIds.map(toItem)
    const logo = input.logoAssetId ? toItem(input.logoAssetId) : undefined
    const brand = input.brand !== undefined ? await this.loadBrand(input.brand) : project?.brand ?? null
    const allProtected = items.filter((item) => isProtected(item.asset))
    const variants = generateLayouts({
      width,
      height,
      items: items.map(({ assetId, aspect }) => ({ assetId, aspect })),
      ...(logo ? { logo: { assetId: logo.assetId, aspect: logo.aspect } } : {}),
      style: input.style ?? 'auto',
      variants: input.variants ?? 2,
      ...(input.margin !== undefined ? { margin: input.margin } : {}),
      ...(input.textArea ? { textArea: input.textArea } : {}),
      ...(input.text ? { text: input.text } : {}),
      ...(input.frame ? { frame: input.frame as never } : {}),
      ...(input.frameColor ? { frameColor: input.frameColor } : {}),
      brand,
      grants: {
        rotation: allProtected.every((item) => hasGrant(item.asset!, 'rotation')),
        occlusion: allProtected.every((item) => hasGrant(item.asset!, 'occlusion')),
      },
    })
    const pageId = input.pageId ?? '<pageId>'
    const withPage = variants.map((variant) => ({ ...variant, operations: variant.operations.map((op) => ({ ...op, pageId })) }))
    let applied: unknown
    if (input.apply) {
      if (!project || !dir || !page) throw new DesignError('INVALID_INPUT', 'apply needs project and pageId.')
      const chosen = withPage.find((variant) => variant.variant === input.apply!.variant)
      if (!chosen) throw new DesignError('INVALID_INPUT', `Variant ${input.apply.variant} does not exist (1..${withPage.length}).`)
      const clear = input.apply.mode === 'replace' ? page.layers.map((layer) => ({ op: 'remove_layer', pageId: page.id, layerId: layer.id })) : []
      applied = await this.applyOperations({ project: dir, operations: [...clear, ...chosen.operations] })
    }
    return {
      canvas: { width, height },
      variants: withPage,
      ...(applied ? { applied } : {}),
      usage: 'Pass a variant\'s operations to apply_operations (pageId filled in when you gave one), then adjust freely. No remote model is called and no pixels are generated.',
    }
  }

  // ---------------------------------------------------------------------------
  // 6. apply_operations
  // ---------------------------------------------------------------------------

  async applyOperations(input: { project: string; operations: unknown[]; expectedRevision?: number }) {
    const dir = this.resolveProjectDir(input.project)
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      if (input.expectedRevision !== undefined && input.expectedRevision !== project.revision) {
        throw new DesignError('REVISION_CONFLICT', `Project is at revision ${project.revision}, expected ${input.expectedRevision}. Re-read it with inspect_design.`)
      }
      const result = applyOperations(project, input.operations, this.config.limits)
      await saveProject(dir, result.project)
      const lookup = assetLookup(result.project)
      const changed = result.project.pages.filter((page) => result.changedPages.includes(page.id))
      return {
        ok: true,
        revision: result.project.revision,
        results: result.results,
        changedPages: changed.map((page) => ({
          ...this.pageSummary(result.project, page),
          layers: flattenLayers(page, lookup).map((flat) => ({ id: flat.layer.id, type: flat.layer.type, name: flat.layer.name, bounds: roundRect(flat.bounds) })),
        })),
        hint: 'Text heights are estimates until render_preview/inspect_design measures them.',
      }
    })
  }

  // ---------------------------------------------------------------------------
  // rendering helpers
  // ---------------------------------------------------------------------------

  private async measure(dir: string, project: Project, page: PageT, mode: 'full' | 'layout', screenshot: boolean): Promise<RenderOutput> {
    return this.renderer.renderPage({ projectDir: dir, project, page, html: { mode }, screenshot, measure: true, checkFonts: true })
  }

  private describeLayers(project: Project, page: PageT, render?: RenderOutput) {
    const lookup = assetLookup(project)
    const measures = new Map((render?.layers ?? []).map((item) => [item.layerId, item]))
    const heights = new Map([...measures.values()].filter((m) => m.text).map((m) => [m.layerId, m.height]))
    return flattenLayers(page, lookup, heights).map((flat) => {
      const layer = flat.layer
      const measure = measures.get(layer.id)
      const assetId = layerAssetId(layer)
      const asset = assetId ? lookup(assetId) : undefined
      const base: Record<string, unknown> = {
        id: layer.id,
        type: layer.type,
        ...(layer.name ? { name: layer.name } : {}),
        order: flat.order,
        ...(flat.parentIds.length > 0 ? { parent: flat.parentIds.at(-1) } : {}),
        x: layer.x, y: layer.y, width: round(layerSize(layer, lookup, heights).width), height: round(flat.size.height),
        rotation: layer.rotation,
        opacity: layer.opacity,
        visible: layer.visible,
        bounds: measure?.bounds ?? roundRect(flat.bounds),
        measured: Boolean(measure),
      }
      if (layer.type === 'text') {
        base['text'] = layer.text
        base['style'] = { fontFamily: layer.style.fontFamily, fontSize: layer.style.fontSize, fontWeight: layer.style.fontWeight, color: layer.style.color, align: layer.style.align, lineHeight: layer.style.lineHeight }
        if (measure?.text) base['textMeasure'] = measure.text
        const font = render?.fonts.find((item) => item.layerId === layer.id)
        if (font) base['font'] = { status: font.status, used: font.used.map((entry) => entry.family) }
      }
      if (layer.type === 'shape') base['shape'] = layer.shape
      if (layer.type === 'device') base['frame'] = layer.frame
      if (assetId) {
        const polygon = protectedContentPolygon(flat, lookup)
        const display = polygon ? boundsOf(polygon) : undefined
        base['asset'] = {
          id: assetId,
          exists: Boolean(asset),
          purpose: asset?.purpose,
          protected: asset?.protection.enabled ?? false,
          native: asset ? { width: asset.width, height: asset.height } : undefined,
          displayed: display ? roundRect(display) : undefined,
          displayScale: polygon && asset ? round(Math.hypot(polygon[1]!.x - polygon[0]!.x, polygon[1]!.y - polygon[0]!.y) / Math.max(1, asset.width)) : undefined,
          aspectPreserved: layer.type === 'device' || (layer.type === 'image' && layer.fit !== 'fill'),
          ...(layer.type === 'device' ? { screenCornerRadius: round(effectiveScreenRadius(flat, lookup)) } : {}),
        }
      }
      return base
    })
  }

  // ---------------------------------------------------------------------------
  // 7. inspect_design
  // ---------------------------------------------------------------------------

  async inspectDesign(input: { project: string; pageId?: string; measure?: boolean }) {
    const { dir, project } = await this.load(input.project)
    const pages = this.pagesOf(project, input.pageId ? [input.pageId] : undefined)
    const measure = input.measure ?? true
    const out = []
    for (const page of pages) {
      let render: RenderOutput | undefined
      let measureError: string | undefined
      if (measure) {
        try {
          render = await this.measure(dir, project, page, 'layout', false)
        } catch (error) {
          measureError = (error as Error).message
        }
      }
      const issues = validatePage(project, page, render ? { render } : {})
      out.push({
        page: { ...this.pageSummary(project, page), backgroundSpec: page.background },
        layers: this.describeLayers(project, page, render),
        overlaps: overlapsOf(project, page, render),
        issues,
        ...(measureError ? { measureError } : {}),
      })
    }
    return {
      projectId: project.id,
      revision: project.revision,
      brand: project.brand,
      assets: project.assets.map((asset) => this.assetSummary(asset)),
      pages: out,
    }
  }

  // ---------------------------------------------------------------------------
  // 8. render_preview
  // ---------------------------------------------------------------------------

  async renderPreview(input: { project: string; pageIds?: string[]; mode?: 'full' | 'layout'; returnImage?: 'none' | 'layout' | 'full'; userConsent?: string }) {
    const { dir, project } = await this.load(input.project)
    const pages = this.pagesOf(project, input.pageIds)
    if (pages.length > this.config.limits.maxPagesPerExport) throw new DesignError('TOO_MANY_PAGES', `At most ${this.config.limits.maxPagesPerExport} pages per call.`)
    const returnImage = input.returnImage ?? 'none'
    if (returnImage === 'full') {
      if (!this.config.allowImageReturn) throw new DesignError('IMAGE_RETURN_DISABLED', 'This server was started with image return disabled.')
      if (!input.userConsent || input.userConsent.trim().length < 3) {
        throw new DesignError('CONSENT_REQUIRED', 'returnImage "full" sends the complete design (including screenshots) to the MCP client, which may upload it to a remote model. Ask the user first and pass their words in userConsent.')
      }
    }
    const mode = input.mode ?? 'full'
    const results = []
    const images: { data: string; mimeType: string; pageId: string; kind: 'layout' | 'full' }[] = []
    for (const page of pages) {
      const render = await this.measure(dir, project, page, mode, true)
      const file = path.join(dir, 'previews', `${safeName(page.name)}-${page.id}-r${project.revision}${mode === 'layout' ? '-layout' : ''}.png`)
      await fs.mkdir(path.dirname(file), { recursive: true })
      await fs.writeFile(file, render.png!)
      const issues = validatePage(project, page, { render })
      results.push({
        pageId: page.id,
        file,
        mode,
        width: render.width,
        height: render.height,
        renderMs: render.durationMs,
        layers: this.describeLayers(project, page, render),
        fonts: render.fonts,
        summary: summarizeIssues(issues),
        issues,
      })
      if (returnImage !== 'none') {
        let png = render.png!
        if (returnImage === 'layout' && mode !== 'layout') {
          png = (await this.measure(dir, project, page, 'layout', true)).png!
        }
        const max = this.config.limits.previewMaxSide
        const scaled = await sharp(png).resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true }).png().toBuffer()
        images.push({ data: scaled.toString('base64'), mimeType: 'image/png', pageId: page.id, kind: returnImage })
      }
    }
    if (returnImage === 'full') {
      await this.withLock(dir, async () => {
        const fresh = (await this.load(dir)).project
        fresh.audit.push({ at: new Date().toISOString(), action: 'full_preview_returned', detail: `pages ${pages.map((p) => p.id).join(', ')}; consent: ${input.userConsent!.slice(0, 300)}` })
        await saveProject(dir, fresh)
      })
    }
    return {
      result: {
        projectId: project.id,
        revision: project.revision,
        previews: results,
        imageTransfer: returnImage === 'none'
          ? 'No image content returned. Preview PNGs were written to the project previews/ folder on this machine.'
          : returnImage === 'layout'
            ? 'Returned layout previews: protected screenshots/logos are replaced by labelled placeholders.'
            : 'Returned full previews with user consent. The MCP client may forward them to a remote model.',
      },
      images,
    }
  }

  // ---------------------------------------------------------------------------
  // 9. validate_design
  // ---------------------------------------------------------------------------

  async validateDesign(input: { project: string; pageIds?: string[]; pixelCheck?: boolean }) {
    const { dir, project } = await this.load(input.project)
    const pages = this.pagesOf(project, input.pageIds)
    const integrity = await checkAssetFiles(dir, project, referencedAssetIds(project, pages))
    const issues: Issue[] = integrityIssues(integrity)
    const fidelity: Record<string, FidelityReport[]> = {}
    if (issues.length === 0) {
      for (const page of pages) {
        try {
          const render = await this.measure(dir, project, page, 'full', input.pixelCheck !== false)
          const reports = input.pixelCheck === false ? [] : await checkFidelity(this.renderer, dir, project, page, render.png!)
          if (reports.length > 0) fidelity[page.id] = reports
          issues.push(...validatePage(project, page, { render, fidelity: reports }))
        } catch (error) {
          issues.push(...validatePage(project, page))
          issues.push({ severity: 'error', code: error instanceof DesignError ? error.code : 'RENDER_FAILED', pageId: page.id, message: (error as Error).message })
        }
      }
    }
    if (pages.length === 0) issues.push({ severity: 'error', code: 'NO_PAGES', message: 'The project has no pages.' })
    const summary = summarizeIssues(issues)
    return {
      projectId: project.id,
      revision: project.revision,
      exportReady: summary.errors === 0,
      summary,
      issues,
      assetIntegrity: integrity,
      fidelity,
    }
  }

  // ---------------------------------------------------------------------------
  // 10. export_design
  // ---------------------------------------------------------------------------

  async exportDesign(input: {
    project: string
    pageIds?: string[]
    formats?: ('png' | 'zip' | 'project')[]
    outputDir?: string
    overwrite?: boolean
    verifyFidelity?: boolean
    zipName?: string
  }) {
    const { dir, project } = await this.load(input.project)
    const pages = this.pagesOf(project, input.pageIds)
    if (pages.length === 0) throw new DesignError('NO_PAGES', 'Nothing to export: the project has no pages.')
    if (pages.length > this.config.limits.maxPagesPerExport) throw new DesignError('TOO_MANY_PAGES', `At most ${this.config.limits.maxPagesPerExport} pages per export.`)
    const formats = new Set(input.formats ?? ['png'])
    const outDir = input.outputDir
      ? this.guard.resolve(input.outputDir, 'output')
      : path.join(dir, 'exports', input.overwrite ? 'latest' : `${timestamp()}-r${project.revision}`)

    // Integrity gate: only the assets this export uses.
    const integrity = await checkAssetFiles(dir, project, referencedAssetIds(project, pages))
    const blocking: Issue[] = integrityIssues(integrity)
    if (blocking.length > 0) throw new DesignError('EXPORT_BLOCKED', blocking.map((issue) => issue.message).join(' '), blocking)

    const rendered: { page: PageT; png: Buffer; fidelity: FidelityReport[]; issues: Issue[] }[] = []
    for (const page of pages) {
      const render = await this.measure(dir, project, page, 'full', true)
      const fidelity = input.verifyFidelity === false ? [] : await checkFidelity(this.renderer, dir, project, page, render.png!)
      const issues = validatePage(project, page, { render, fidelity })
      rendered.push({ page, png: render.png!, fidelity, issues })
    }
    const errors = rendered.flatMap((item) => item.issues.filter((issue) => issue.severity === 'error'))
    if (errors.length > 0) {
      throw new DesignError('EXPORT_BLOCKED', `Export blocked by ${errors.length} error(s): ${errors.slice(0, 5).map((issue) => issue.message).join(' ')}`, errors)
    }

    const planned: { file: string; data: Buffer }[] = []
    const usedNames = new Set<string>()
    const pngNames = rendered.map(({ page }, index) => {
      let name = `${String(index + 1).padStart(2, '0')}-${safeName(page.name)}-${page.width}x${page.height}.png`
      while (usedNames.has(name)) name = name.replace(/\.png$/, `-${page.id}.png`)
      usedNames.add(name)
      return name
    })
    if (formats.has('png')) rendered.forEach((item, index) => planned.push({ file: path.join(outDir, pngNames[index]!), data: item.png }))
    if (formats.has('zip')) {
      const zip = new JSZip()
      rendered.forEach((item, index) => zip.file(pngNames[index]!, item.png, { binary: true, compression: 'STORE' }))
      const data = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' })
      planned.push({ file: path.join(outDir, `${safeName(input.zipName ?? project.name)}.zip`), data })
    }
    const projectCopy = formats.has('project') ? path.join(outDir, `${safeName(project.name)}.shotluma`) : undefined

    if (!input.overwrite) {
      const conflicts: string[] = []
      for (const item of planned) if (await exists(item.file)) conflicts.push(item.file)
      if (projectCopy && await exists(projectCopy)) conflicts.push(projectCopy)
      if (conflicts.length > 0) {
        throw new DesignError('OUTPUT_EXISTS', `Refusing to overwrite existing files: ${conflicts.join(', ')}. Choose another outputDir, or pass overwrite: true if the user asked to replace them.`)
      }
    }
    await fs.mkdir(outDir, { recursive: true })
    const files: { path: string; format: string; bytes: number; width?: number; height?: number; pageId?: string }[] = []
    for (const [index, item] of planned.entries()) {
      await fs.writeFile(item.file, item.data)
      if (item.file.endsWith('.png')) {
        const meta = await sharp(item.data).metadata()
        const page = rendered[index]!.page
        if (meta.width !== page.width || meta.height !== page.height) throw new DesignError('EXPORT_SIZE_MISMATCH', `${item.file} is ${meta.width}×${meta.height}, expected ${page.width}×${page.height}.`)
        files.push({ path: item.file, format: 'png', bytes: item.data.length, width: meta.width, height: meta.height, pageId: page.id })
      } else {
        files.push({ path: item.file, format: 'zip', bytes: item.data.length })
      }
    }
    if (projectCopy) {
      await copyProject(dir, project, projectCopy)
      files.push({ path: projectCopy, format: 'project', bytes: 0 })
    }
    await this.withLock(dir, async () => {
      const fresh = (await this.load(dir)).project
      fresh.audit.push({ at: new Date().toISOString(), action: 'export', detail: `${files.length} file(s) to ${outDir} (revision ${project.revision})` })
      await saveProject(dir, fresh)
    })
    return {
      projectId: project.id,
      revision: project.revision,
      outputDir: outDir,
      files,
      checks: {
        assetIntegrity: integrity,
        fidelity: Object.fromEntries(rendered.map((item) => [item.page.id, item.fidelity])),
        warnings: rendered.flatMap((item) => item.issues.filter((issue) => issue.severity === 'warning')),
      },
    }
  }
}

const round = (value: number) => Math.round(value * 100) / 100

async function exists(file: string) {
  try {
    await fs.access(file)
    return true
  } catch {
    return false
  }
}

/** Re-editable copy: design.json plus only the assets it references, verified by hash. */
async function copyProject(dir: string, project: Project, target: string) {
  await initProjectDir(target)
  for (const asset of project.assets) {
    const data = await fs.readFile(path.join(dir, asset.file))
    await fs.mkdir(path.dirname(path.join(target, asset.file)), { recursive: true })
    await fs.writeFile(path.join(target, asset.file), data, { flag: 'wx' })
  }
  await saveProject(target, project)
}

function overlapsOf(project: Project, page: PageT, render?: RenderOutput) {
  const lookup = assetLookup(project)
  const measures = new Map((render?.layers ?? []).map((item) => [item.layerId, item.bounds]))
  const flats = flattenLayers(page, lookup).filter((flat) => flat.visible && flat.layer.type !== 'group')
  const out: { above: string; below: string; area: number; ratioOfSmaller: number }[] = []
  for (let i = 0; i < flats.length; i += 1) {
    for (let j = i + 1; j < flats.length; j += 1) {
      const a = measures.get(flats[i]!.layer.id) ?? flats[i]!.bounds
      const b = measures.get(flats[j]!.layer.id) ?? flats[j]!.bounds
      const x = Math.max(a.x, b.x)
      const y = Math.max(a.y, b.y)
      const w = Math.min(a.x + a.width, b.x + b.width) - x
      const h = Math.min(a.y + a.height, b.y + b.height) - y
      if (w <= 0 || h <= 0) continue
      const area = w * h
      out.push({ above: flats[j]!.layer.id, below: flats[i]!.layer.id, area: Math.round(area), ratioOfSmaller: round(area / Math.max(1, Math.min(a.width * a.height, b.width * b.height))) })
    }
  }
  return out
}

export { Page }
