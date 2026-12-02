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
import { deviceGeometryFor, flattenLayers, layerSize, roundRect, protectedContentPolygon, boundsOf, type ScreenDisplay } from '../engine/geometry.js'
import { newId } from '../engine/ids.js'
import { applyOperations, assetLookup } from '../engine/operations.js'
import { effectiveScreenRadius, hasGrant, isProtected, layerAssetId } from '../engine/protection.js'
import { Brand, Page, SCHEMA_VERSION, VisualSystem, type Layer, type Page as PageT, type Project, type WorkflowMode } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { generateLayouts, LAYOUT_LABELS, LAYOUT_STYLES, type LayoutStyle } from '../layout/layouts.js'
import { Renderer, type RenderOutput } from '../renderer/renderer.js'
import { PathGuard } from '../security/paths.js'
import { DESIGN_FILE, initProjectDir, loadProject, projectExists, saveProject } from '../project/store.js'
import { listVisualStyles } from '../style/visual-styles.js'
import { effectiveProject, presentationReport, SCREEN_DISPLAY_GUIDE, type PresentationEntry } from '../presentation/screen-display.js'
import { displayPreviewSheet, previewScreenDisplay } from '../presentation/display-preview.js'
import { ART_DIRECTIONS, listArtDirections } from '../art/catalog.js'
import { assertDistinct, autoCombos, compareCompositions, compareDeviceStructures, completeCombo, describeComposition, LETTERS, screenshotsFor, seedOf, textFromPage, type ComboInput } from '../art/candidates.js'
import { defaultDeviceLayout } from '../art/device-layout-catalog.js'
import { compose, type ComposeText } from '../art/composer.js'
import { fontsFor } from '../art/fonts.js'
import { derivePalette, productColors } from '../art/palette.js'
import { readVerifiedAsset, verifiedAsset, type RenderRequest } from '../renderer/renderer.js'
import type { ArtCombo, CandidateMeta, DeviceLayout, DeviceLayoutReport } from '../engine/schema.js'
import { withProjectLock } from '../project/lock.js'
import { readIndex, readSnapshot, recordRevision, restoredProject, setRedo, stateOf, type Actor } from '../project/history.js'
import { continuePhrase, newFeedback, readCollab, writeCollab, type FeedbackItem } from '../collab/collab.js'
import { assertConsistent } from '../engine/operations.js'
import { checkFidelity, type FidelityReport } from '../validation/fidelity.js'
import { checkAssetFiles, integrityIssues, referencedAssetIds, validatePage, type Issue } from '../validation/validate.js'
import { activeCandidates, checkWorkflowExport, isInteractive, workflowInfo } from './workflow.js'
import { thumbnailInfo } from '../style/catalog-thumbnails.js'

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
  private readonly candidateRenders = new Map<string, RenderOutput>()
  /** Shown in lock files and history ("mcp" or "studio"). */
  owner = 'mcp'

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

  /** Serializes load-modify-save cycles per project: in this process (queue) and across processes (lock file). */
  async withLock<T>(dir: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(dir) ?? Promise.resolve()
    const run = previous.catch(() => undefined).then(() => withProjectLock(dir, `shotluma-design-mcp ${this.owner}`, task))
    this.locks.set(dir, run.catch(() => undefined))
    return run
  }

  async load(ref: string) {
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
    return { id: page.id, name: page.name, width: page.width, height: page.height, background: page.background.type, layers, ...(page.preview ? { preview: page.preview } : {}) }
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

  private parseVisualSystem(raw: unknown): Project['visualSystem'] {
    if (raw === undefined || raw === null) return null
    const parsed = VisualSystem.safeParse({ ...(raw as Record<string, unknown>), updatedAt: new Date().toISOString() })
    if (!parsed.success) throw new DesignError('INVALID_INPUT', `visualSystem is invalid: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
    return parsed.data
  }

  // ---------------------------------------------------------------------------
  // 1. create_project
  // ---------------------------------------------------------------------------

  async createProject(input: { name: string; directory: string; width?: number; height?: number; pages?: PageSpec[]; brand?: unknown; visualSystem?: unknown; workflowMode?: WorkflowMode }) {
    const dir = this.guard.resolve(input.directory, 'project')
    if (await projectExists(dir)) throw new DesignError('PROJECT_EXISTS', `${dir} already contains a ${DESIGN_FILE}. Use open_project.`)
    const brand = await this.loadBrand(input.brand)
    const visualSystem = this.parseVisualSystem(input.visualSystem)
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
      visualSystem,
      ...(input.workflowMode ? { workflow: { mode: input.workflowMode } } : {}),
      assets: [],
      pages: [],
      audit: [{ at: nowIso, action: 'create_project', detail: `${brand ? 'with brand configuration' : 'no brand configuration'}${visualSystem ? `; visual system ${visualSystem.direction} (${visualSystem.status})` : ''}` }],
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
      visualSystem: project.visualSystem,
      ...workflowInfo(project),
      next: isInteractive(project)
        ? 'Import the original assets. Use generate_candidates and render_preview to show three options, then offer Studio and chat selection.'
        : 'import_assets → generate_layout, compose_series or apply_operations → render_preview. Reuse a confirmed visualSystem.',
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
      visualSystem: project.visualSystem,
      ...workflowInfo(project),
      ...(project.visualSystem ? {} : { visualSystemHint: 'No visual system saved yet. Before designing, choose a direction (list_visual_styles) and save it with set_visual_system so later pages stay consistent.' }),
      pages: project.pages.map((page) => this.pageSummary(project, page)),
      assets: project.assets.map((asset) => ({ ...this.assetSummary(asset), integrity: integrity.find((item) => item.assetId === asset.id) })),
      recoverable: problems.length === 0,
      problems,
    }
  }

  async setWorkflowMode(input: { project: string; mode: WorkflowMode; userRequest: string; expectedRevision?: number }) {
    const dir = this.resolveProjectDir(input.project)
    const request = input.userRequest.trim().slice(0, 600)
    if (!request) throw new DesignError('AUTHORIZATION_REQUIRED', 'Record the user’s request to change the workflow mode.')
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      this.assertRevision(project, input.expectedRevision)
      const updated: Project = { ...project, workflow: { mode: input.mode }, revision: project.revision + 1, updatedAt: new Date().toISOString() }
      updated.audit = [...project.audit, { at: updated.updatedAt, action: 'set_workflow_mode', detail: `${input.mode}: ${request}` }]
      await saveProject(dir, updated)
      await recordRevision(dir, project, updated, { actor: 'user', summary: `Changed workflow to ${input.mode}: ${request}` })
      return { projectId: updated.id, revision: updated.revision, ...workflowInfo(updated) }
    })
  }

  // ---------------------------------------------------------------------------
  // 2b. list_projects / delete_project
  // ---------------------------------------------------------------------------

  /** Finds design projects (folders with design.json) under the allowed directories. Read-only. */
  async listProjects(input: { root?: string; maxDepth?: number } = {}) {
    const roots = input.root ? [this.guard.resolve(input.root, 'search root')] : [...this.guard.allowedRoots]
    const maxDepth = Math.max(0, Math.min(input.maxDepth ?? 3, 6))
    const skip = new Set(['node_modules', 'assets', 'previews', 'exports', TRASH_DIR])
    const found = new Map<string, Record<string, unknown>>()
    let visited = 0
    let truncated = false
    const walk = async (dir: string, depth: number): Promise<void> => {
      if (found.size >= MAX_LISTED_PROJECTS || visited >= MAX_VISITED_DIRS) { truncated = true; return }
      visited += 1
      let entries: import('node:fs').Dirent[]
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      if (entries.some((entry) => entry.isFile() && entry.name === DESIGN_FILE)) {
        found.set(dir, await projectSummaryAt(dir))
        return // projects do not nest
      }
      if (depth >= maxDepth) return
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || skip.has(entry.name)) continue
        await walk(path.join(dir, entry.name), depth + 1)
      }
    }
    for (const root of roots) await walk(root, 0)
    const projects = [...found.values()].sort((a, b) => String(b['updatedAt'] ?? '').localeCompare(String(a['updatedAt'] ?? '')))
    return {
      searched: roots,
      maxDepth,
      count: projects.length,
      projects,
      ...(truncated ? { truncated: true, hint: `Stopped after ${MAX_LISTED_PROJECTS} projects or ${MAX_VISITED_DIRS} folders; pass a narrower "root".` } : {}),
      note: 'Pass a projectPath to open_project. Only allowed directories are searched.',
    }
  }

  /**
   * Moves a project folder into a sibling ".shotluma-trash" folder (recoverable; nothing is
   * permanently deleted). Requires `confirm` to repeat the project name exactly.
   */
  async deleteProject(input: { project: string; confirm: string }) {
    const dir = this.resolveProjectDir(input.project)
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      if (input.confirm !== project.name) {
        throw new DesignError('CONFIRMATION_REQUIRED', `To move project "${project.name}" (${dir}) to the trash, ask the user and pass confirm: "${project.name}" exactly.`)
      }
      if (this.guard.allowedRoots.some((root) => path.resolve(root) === path.resolve(dir))) {
        throw new DesignError('INVALID_INPUT', `${dir} is an allowed root folder itself; it is not moved. Delete it manually if that is really intended.`)
      }
      const trash = this.guard.resolve(path.join(path.dirname(dir), TRASH_DIR), 'trash folder')
      await fs.mkdir(trash, { recursive: true })
      const target = path.join(trash, `${safeName(path.basename(dir))}-${timestamp()}`)
      await fs.rename(dir, target)
      for (const [id, known] of this.registry) if (known === dir) this.registry.delete(id)
      return {
        ok: true,
        projectId: project.id,
        name: project.name,
        movedFrom: dir,
        movedTo: target,
        recoverable: true,
        note: 'Nothing was permanently deleted. To restore, move the folder back. To free the space, the user can delete it from the trash folder themselves.',
      }
    })
  }

  // ---------------------------------------------------------------------------
  // 3. import_assets
  // ---------------------------------------------------------------------------

  async importAssets(input: { project: string; assets: ImportItem[] }) {
    const started = performance.now()
    const dir = this.resolveProjectDir(input.project)
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      const before = structuredClone(project)
      const reports = await importAssets(dir, project, input.assets, this.guard, this.config.limits)
      project.revision += 1
      project.updatedAt = new Date().toISOString()
      project.audit.push({ at: project.updatedAt, action: 'import_assets', detail: reports.map((report) => `${report.asset.id}${report.deduplicated ? ' (existing)' : ''}`).join(', ') })
      await saveProject(dir, project)
      await recordRevision(dir, before, project, { actor: 'ai', summary: `Imported ${reports.length} asset(s)` })
      return {
        projectId: project.id,
        revision: project.revision,
        ...workflowInfo(project),
        timingMs: { import: Math.round(performance.now() - started) },
        assets: reports.map((report) => ({ ...this.assetSummary(report.asset), deduplicated: report.deduplicated, integrity: report.integrity })),
        note: 'Files were copied byte-for-byte into the project (no re-encoding). Image bytes are not returned.',
      }
    })
  }

  // ---------------------------------------------------------------------------
  // 4. list_layout_styles
  // ---------------------------------------------------------------------------

  listLayoutStyles() {
    const { compositions, deviceLayouts } = this.listArtDirections({ detail: 'summary' })
    return {
      styles: (Object.keys(LAYOUT_STYLES) as LayoutStyle[]).map((id) => ({ id, ...LAYOUT_STYLES[id], ...LAYOUT_LABELS[id], ...thumbnailInfo('layout', id) })),
      compositions,
      deviceLayouts,
      studioRecommendation: { offer: true, launch: 'on_request' },
      frames: {
        none: 'Screenshot only (optional shadow/corner radius).',
        thin: 'Hairline bezel around the screen.',
        phone: 'Generic phone body with side buttons.',
        tablet: 'Generic tablet body.',
        laptop: 'Screen lid plus keyboard base.',
        browser: 'Browser window with toolbar and address pill.',
        window: 'Desktop app window with title bar.',
      },
      screenDisplays: {
        rectangle: 'Original rectangle: square display, the screenshot edge to edge, nothing cut.',
        preserve: 'Complete screenshot (default): rounded display, the screenshot inset fully inside it, band filled with its own edge colors. Nothing cut.',
        rounded: 'Real device corners: the display radius is applied to the screenshot itself, corner pixels are cut. Protected screenshots need the user\'s cornerRadius grant, otherwise capped to 3%.',
      },
      notes: [
        'These are composition (geometry) starting points. For the look (palette, type, background, decoration, device treatment) see list_visual_styles.',
        'Styles are optional starting points. apply_operations can create any composition without them.',
        'Device screens always take the screenshot\'s own aspect ratio; frames never force a ratio.',
        'Tilted/overlapping arrangements need the user\'s rotation/occlusion grant on protected screenshots.',
      ],
    }
  }

  // ---------------------------------------------------------------------------
  // 4b. list_visual_styles
  // ---------------------------------------------------------------------------

  listVisualStyles(input: { ids?: string[]; detail?: 'summary' | 'full' } = {}) {
    return listVisualStyles(input)
  }

  // ---------------------------------------------------------------------------
  // 4c. art directions: list_art_directions / generate_candidates / compose_series
  // ---------------------------------------------------------------------------

  listArtDirections(input: { detail?: 'summary' | 'full' } = {}) {
    return listArtDirections(input)
  }

  /**
   * One candidate page per art-direction combination, built from the same canvas, screenshots
   * and copy, marked as direction previews (export skips them). Applied atomically.
   */
  async generateCandidates(input: {
    project: string
    pageId?: string
    basisPageId?: string
    width?: number
    height?: number
    assetIds?: string[]
    text?: ComposeText
    combos?: ComboInput[]
    count?: number
    rationales?: string[]
    createdBy?: 'ai' | 'user' | 'studio'
    expectedRevision?: number
  }, basis?: PageT) {
    const started = performance.now()
    const { dir, project } = await this.load(input.project)
    this.assertRevision(project, input.expectedRevision)
    const source = input.pageId ? this.pagesOf(project, [input.pageId])[0] : undefined
    const candidate = basis ?? (input.basisPageId ? this.pagesOf(project, [input.basisPageId])[0] : activeCandidates(project).find((page) => page.preview?.candidate?.sourcePageId === source?.id))
    const width = input.width ?? candidate?.width ?? source?.width
    const height = input.height ?? candidate?.height ?? source?.height
    if (!width || !height) throw new DesignError('INVALID_INPUT', 'Give pageId (its canvas, screenshots and copy are reused) or width + height.')
    const shots = screenshotsFor(project, candidate ?? source, input.assetIds ?? candidate?.preview?.candidate?.assetIds)
    const styles = project.visualSystem?.styles ?? []
    const keepAllScreens = isInteractive(project)
    const count = Math.max(2, Math.min(input.count ?? 3, 4))
    const previous = candidate?.preview?.candidate?.round
    const avoid = previous && keepAllScreens
      ? this.candidatesOf(project).filter(({ meta }) => meta.round === previous).map(({ meta }) => meta.combo.artDirection)
      : []
    const automatic = () => {
      const fresh = autoCombos(count, styles, shots.length, avoid, keepAllScreens)
      if (fresh.length === count) return fresh
      return [...fresh, ...autoCombos(count, styles, shots.length, [], keepAllScreens).filter((option) => fresh.every((value) => option.artDirection !== value.artDirection))].slice(0, count)
    }
    const combos: ArtCombo[] = input.combos && input.combos.length > 0
      ? input.combos.map((combo) => completeCombo(combo, styles, shots.length))
      : automatic()
    if (combos.length > 6) throw new DesignError('INVALID_INPUT', 'At most 6 candidates per round.')
    const notes = assertDistinct(combos)
    const analysisStarted = performance.now()
    const colors = await productColors(await readVerifiedAsset(dir, shots[0]!))
    const analysisMs = Math.round(performance.now() - analysisStarted)
    if (colors.placeholderAccent) notes.push('The screenshots have no saturated color; a neutral blue accent is used. Give brand colors (set_visual_system palette.accent) for a better match.')
    const text: ComposeText = { ...(candidate?.preview?.candidate?.copy ?? textFromPage(candidate ?? source)), ...(input.text ?? {}) }
    const pageChoice = candidate?.screenDisplay ?? source?.screenDisplay
    const display: ScreenDisplay = pageChoice?.mode ?? project.visualSystem?.screenDisplayPreference?.mode ?? 'preserve'
    const round = newId('rd')
    const createdAt = new Date().toISOString()
    const operations: Record<string, unknown>[] = []
    const summaries: { pageId: string; label: string; combo: ArtCombo; rationale: string; notes: string[]; degraded: string[]; deviceLayout?: DeviceLayoutReport; design: ReturnType<typeof describeComposition> }[] = []
    const fonts = fontsFor(Object.values(text).flat().join(' '))
    const items = shots.map((asset) => ({ assetId: asset.id, aspect: asset.width / Math.max(1, asset.height), protected: asset.protection.enabled, grants: Object.keys(asset.protection.grants) as never }))
    combos.forEach((requested, index) => {
      const inferred = keepAllScreens && shots.length > 1 && !requested.deviceLayout
      const palette = derivePalette(colors, requested.artDirection, requested.visualStyles, project.visualSystem)
      const build = (combo: ArtCombo) => {
        const result = compose({
          width, height, text, combo, palette, fonts, display, items, keepAllScreens,
          seed: seedOf(keepAllScreens || combo.deviceLayout ? `${project.id}:${combo.artDirection}:${combo.composition}` : `${round}:${index}`),
        })
        return { combo, result, design: describeComposition(result, combo, width, height) }
      }
      const differentFromEarlier = (option: ReturnType<typeof build>) => summaries.every((prior) =>
        compareDeviceStructures(prior.design.deviceStructure, option.design.deviceStructure).distinct)
      let built = build(inferred ? { ...requested, deviceLayout: { id: defaultDeviceLayout(requested) } } : requested)
      if (inferred && !differentFromEarlier(built)) {
        const alternatives = ['linear-array', 'asymmetric', 'floating-depth', 'center-hero', 'triangular', 'staggered', 'freeform', 'diagonal-flow'] as const
        const seen = new Set(summaries.map((item) => item.combo.deviceLayout?.id))
        for (const id of alternatives) {
          if (seen.has(id) || id === built.combo.deviceLayout?.id) continue
          const option = build({ ...requested, deviceLayout: { id } })
          const report = option.result.devicePlan?.report
          if (report && report.minScreenSide >= report.targetMinSide * 0.82 && differentFromEarlier(option)) {
            built = option
            break
          }
        }
      }
      const { combo, result, design } = built
      const layoutReport = result.devicePlan ? { deviceLayout: result.devicePlan.report } : {}
      const pageId = newId('pg')
      const label = `${LETTERS[index]} · ${ART_DIRECTIONS[combo.artDirection].name}`
      const rationale = input.rationales?.[index] ?? ART_DIRECTIONS[combo.artDirection].idea
      operations.push({
        op: 'add_page',
        page: {
          id: pageId, name: `Candidate ${LETTERS[index]} — ${ART_DIRECTIONS[combo.artDirection].name}`, width, height, background: result.background,
          preview: { direction: combo.artDirection, label, candidate: { round, combo, ...layoutReport, status: 'proposed', createdBy: input.createdBy ?? 'ai', createdAt, copy: text, assetIds: shots.map((asset) => asset.id), ...(source && !source.preview ? { sourcePageId: source.id } : {}), rationale, ...(result.degraded.length > 0 ? { degraded: result.degraded } : {}) } },
        },
      })
      if (pageChoice) operations.push({ op: 'set_screen_display', scope: 'page', pageId, mode: pageChoice.mode, source: pageChoice.source, ...(pageChoice.reason ? { reason: pageChoice.reason } : {}) })
      operations.push(...result.layers.map((layer) => ({ op: 'add_layer', pageId, layer })))
      summaries.push({ pageId, label, combo, rationale, notes: result.notes, degraded: result.degraded, ...layoutReport, design })
    })
    const differences = compareCompositions(summaries)
    if (shots.length > 1 && differences.some((pair) => !pair.deviceArrangement.distinct)) {
      notes.push('Some options share the same device arrangement at these sizes. The comparison discounts whole-group moves and scaling. Explicit layouts were preserved, and automatic alternatives had to fit the same canvas and readable-screen constraints.')
    } else if (differences.some((pair) => !pair.distinct)) notes.push('Some pairs differ in fewer than three design dimensions. See the measured layout and styling differences.')
    const { ok: _ok, revision, results: _results, changedPages: _pages, hint: _hint, ...workflow } = await this.commitOperations({ project: dir, operations, expectedRevision: project.revision, actor: input.createdBy === 'studio' ? 'user' : 'ai', summary: 'Generated design options' }, (updated) => {
      if (isInteractive(updated)) updated.workflow = { mode: updated.workflow!.mode, round }
    })
    return {
      projectId: project.id,
      revision,
      round,
      candidates: summaries,
      differences,
      notes,
      ...workflow,
      timingMs: { assetAnalysis: analysisMs, candidates: Math.round(performance.now() - started) },
      next: 'render_preview {pageIds:[…candidate ids], comparisonSheet:true} (or open_studio) so the user can compare; then manage_candidates {action:"select"} with their choice, or generate a mix (combos with the composition of one and the artDirection of another, or secondaryArtDirection). Candidates are preview pages: export skips them until selected and promoted.',
    }
  }

  /**
   * Builds (or rebuilds) several pages with one art-direction combination, so a series shares
   * light, material, type and palette. continuous-story slices one panorama across the pages.
   */
  async composeSeries(input: {
    project: string
    combo?: ComboInput
    pages: { pageId?: string; name?: string; assetIds?: string[]; text?: ComposeText }[]
    width?: number
    height?: number
    expectedRevision?: number
  }) {
    const { dir, project } = await this.load(input.project)
    if (input.pages.length === 0) throw new DesignError('INVALID_INPUT', 'pages must list at least one page.')
    const styles = project.visualSystem?.styles ?? []
    const saved = project.visualSystem?.art
    const comboInput: ComboInput | undefined = input.combo ?? (saved?.artDirection ? { artDirection: saved.artDirection, ...(saved.composition ? { composition: saved.composition } : {}), ...(saved.presentation ? { presentation: saved.presentation } : {}), ...(saved.deviceLayout ? { deviceLayout: saved.deviceLayout } : {}), ...(saved.secondaryArtDirection ? { secondaryArtDirection: saved.secondaryArtDirection } : {}) } : undefined)
    if (!comboInput) throw new DesignError('INVALID_INPUT', 'No art direction: pass combo, or select a candidate first (manage_candidates select saves it to visualSystem.art).')
    const existing = input.pages.map((spec) => (spec.pageId ? this.pagesOf(project, [spec.pageId])[0]! : undefined))
    const width = input.width ?? existing.find(Boolean)?.width
    const height = input.height ?? existing.find(Boolean)?.height
    if (!width || !height) throw new DesignError('INVALID_INPUT', 'Give width + height for new pages (or include an existing pageId).')
    const allShots = screenshotsFor(project, undefined)
    const perPage = input.pages.map((spec, index) => screenshotsFor(project, existing[index], spec.assetIds ?? (existing[index] ? undefined : [allShots[index % allShots.length]!.id])))
    const combo = completeCombo(comboInput, styles, Math.max(...perPage.map((list) => list.length)))
    const colors = await productColors(await readVerifiedAsset(dir, perPage[0]![0]!))
    const palette = derivePalette(colors, combo.artDirection, combo.visualStyles, project.visualSystem)
    const operations: Record<string, unknown>[] = []
    const summaries: Record<string, unknown>[] = []
    const count = input.pages.length
    input.pages.forEach((spec, index) => {
      const page = existing[index]
      const pageId = page?.id ?? spec.pageId ?? newId('pg')
      const display: ScreenDisplay = page?.screenDisplay?.mode ?? project.visualSystem?.screenDisplayPreference?.mode ?? 'preserve'
      const shots = perPage[index]!
      const result = compose({
        width: page?.width ?? width, height: page?.height ?? height,
        text: { ...textFromPage(page), ...(spec.text ?? {}) }, combo, palette, fonts: fontsFor(input.pages.map((item) => Object.values(item.text ?? {}).flat().join(' ')).join(' ')), display,
        items: shots.map((asset) => ({ assetId: asset.id, aspect: asset.width / Math.max(1, asset.height), protected: asset.protection.enabled, grants: Object.keys(asset.protection.grants) as never })),
        seed: seedOf(`${project.id}:${combo.artDirection}`) + index,
        series: { index, count },
      })
      if (page) {
        operations.push(...page.layers.map((layer) => ({ op: 'remove_layer', pageId, layerId: layer.id })))
        operations.push({ op: 'set_background', pageId, background: result.background })
        if (spec.name) operations.push({ op: 'update_page', pageId, name: spec.name })
      } else {
        operations.push({ op: 'add_page', page: { id: pageId, name: spec.name ?? `${String(index + 1).padStart(2, '0')}`, width, height, background: result.background } })
      }
      operations.push(...result.layers.map((layer) => ({ op: 'add_layer', pageId, layer })))
      summaries.push({ pageId, assets: shots.map((asset) => asset.id), notes: result.notes, degraded: result.degraded, ...(result.devicePlan ? { deviceLayout: result.devicePlan.report } : {}) })
    })
    const art = { artDirection: combo.artDirection, composition: combo.composition, presentation: combo.presentation, ...(combo.deviceLayout ? { deviceLayout: combo.deviceLayout } : {}), ...(combo.secondaryArtDirection ? { secondaryArtDirection: combo.secondaryArtDirection } : {}) }
    operations.push({ op: 'set_visual_system', visualSystem: {
      ...(project.visualSystem ?? { direction: 'auto', styles: [], status: 'proposed' }), art,
      ...(combo.visualStyles.length ? { styles: combo.visualStyles } : {}),
    } })
    const applied = await this.applyOperations({ project: dir, operations, ...(input.expectedRevision !== undefined ? { expectedRevision: input.expectedRevision } : {}) })
    return { projectId: project.id, revision: applied.revision, combo, pages: summaries, next: 'render_preview the pages, then validate_design and export_design.' }
  }

  // ---------------------------------------------------------------------------
  // 4d. candidates, history, Studio feedback
  // ---------------------------------------------------------------------------

  private candidatesOf(project: Project) {
    return project.pages.filter((page) => page.preview?.candidate).map((page) => ({ page, meta: page.preview!.candidate! }))
  }

  async manageCandidates(input: {
    project: string
    action: 'list' | 'select' | 'reject' | 'promote' | 'remove' | 'mix'
    pageId?: string
    round?: string
    note?: string
    by?: 'user' | 'ai'
    delegatedByUser?: string
    replaceSource?: boolean
    status?: 'proposed' | 'rejected' | 'selected'
    mix?: { from: string[]; composition?: string; artDirection?: string; presentation?: string; secondaryArtDirection?: string; visualStyles?: string | ArtCombo['visualStyles']; deviceLayout?: string | DeviceLayout }
    expectedRevision?: number
  }, channel: 'chat' | 'studio' = 'chat') {
    const dir = this.resolveProjectDir(input.project)
    const { project } = await this.load(dir)
    const all = this.candidatesOf(project)
    const find = (pageId?: string) => {
      const hit = all.find((item) => item.page.id === pageId)
      if (!hit) throw new DesignError('PAGE_NOT_FOUND', `${pageId ?? '(none)'} is not a candidate page. Candidates: ${all.map((item) => item.page.id).join(', ') || 'none'}.`)
      return hit
    }
    const by = input.by ?? 'ai'
    const actor: Actor = by === 'user' ? 'user' : 'ai'
    this.assertRevision(project, input.expectedRevision)
    const rev = { expectedRevision: project.revision }
    const decision = project.workflow?.decision
    const interactive = isInteractive(project)
    const withMeta = (pageId: string, preview: NonNullable<PageT['preview']>, meta: Partial<CandidateMeta>) => ({ op: 'update_page', pageId, preview: { ...preview, candidate: { ...preview.candidate!, ...meta } } })
    switch (input.action) {
      case 'list': {
        const rounds = new Map<string, unknown[]>()
        for (const { page, meta } of all) {
          const list = rounds.get(meta.round) ?? []
          list.push({ pageId: page.id, label: page.preview?.label, status: meta.status, combo: meta.combo, deviceLayout: meta.deviceLayout, rationale: meta.rationale, degraded: meta.degraded, sourcePageId: meta.sourcePageId, createdBy: meta.createdBy, createdAt: meta.createdAt })
          rounds.set(meta.round, list)
        }
        return { projectId: project.id, revision: project.revision, rounds: [...rounds.entries()].map(([round, candidates]) => ({ round, candidates })), art: project.visualSystem?.art ?? null, ...workflowInfo(project) }
      }
      case 'select': {
        const chosen = find(input.pageId)
        const selection = input.note?.trim().slice(0, 600)
        const delegation = by === 'ai' ? input.delegatedByUser?.trim().slice(0, 600) : undefined
        if (interactive && chosen.meta.status === 'rejected') throw new DesignError('INVALID_INPUT', 'Choose an active candidate.')
        if (interactive && by === 'user' && !selection && channel === 'chat') throw new DesignError('AUTHORIZATION_REQUIRED', 'Record the user’s actual words when recording a selection in chat.')
        const label = chosen.page.preview?.label ?? chosen.page.id
        const confirm = by === 'user' || Boolean(delegation)
        const note = delegation ?? selection ?? `Chose ${label} in Studio`
        if (interactive && !confirm) return { ok: true, revision: project.revision, proposed: chosen.page.id, ...workflowInfo(project), next: 'Ask the user to choose, or wait for explicit delegation.' }
        const operations: Record<string, unknown>[] = all.filter((item) => item.meta.round === chosen.meta.round).map((item) =>
          withMeta(item.page.id, item.page.preview!, { status: item.page.id === chosen.page.id ? 'selected' : item.meta.status === 'selected' ? 'proposed' : item.meta.status }))
        const combo = chosen.meta.combo
        const art = { artDirection: combo.artDirection, composition: combo.composition, presentation: combo.presentation, ...(combo.deviceLayout ? { deviceLayout: combo.deviceLayout } : {}), ...(combo.secondaryArtDirection ? { secondaryArtDirection: combo.secondaryArtDirection } : {}), ...(input.note ? { notes: input.note.slice(0, 600) } : {}) }
        operations.push({ op: 'set_visual_system', visualSystem: {
          ...(project.visualSystem ?? { direction: 'auto', styles: [], status: 'proposed' }),
          art, ...(combo.visualStyles.length ? { styles: combo.visualStyles } : {}),
          ...(confirm ? { status: 'confirmed', confirmation: note.slice(0, 500) } : {}),
        } })
        const applied = await this.commitOperations({ project: dir, operations, actor, summary: `Selected candidate ${label}`, ...rev }, (updated) => {
          if (interactive && confirm) {
            updated.workflow!.round = chosen.meta.round
            updated.workflow!.decision = {
              pageId: chosen.page.id, round: chosen.meta.round, revision: updated.revision, label, combo,
              source: delegation ? 'delegated' : channel === 'studio' ? 'studio' : 'user', note,
            }
          }
        })
        await this.addFeedback({ project: dir, author: by, kind: 'select', text: confirm ? note : selection ?? `Suggested ${label}`, pageId: chosen.page.id, round: chosen.meta.round, designRevision: applied.revision, status: by === 'ai' ? 'resolved' : 'open' })
        return { ...applied, selected: chosen.page.id, art, next: interactive && !confirm ? 'Ask the user to choose, or wait for explicit delegation.' : 'Promote this candidate, then refine and validate it. Use compose_series for remaining pages.' }
      }
      case 'reject': {
        const item = find(input.pageId)
        if (interactive && decision?.pageId === item.page.id) throw new DesignError('DESIGN_ALREADY_CONFIRMED', 'Start a new round to change a confirmed direction.')
        const applied = await this.commitOperations({ project: dir, operations: [withMeta(item.page.id, item.page.preview!, { status: 'rejected' })], actor, summary: `Rejected candidate ${item.page.preview?.label ?? item.page.id}`, ...rev }, (updated) => {
          if (updated.workflow) delete updated.workflow.previewRevision
        })
        if (by === 'user') await this.addFeedback({ project: dir, author: 'user', kind: 'reject', text: input.note ?? `Rejected ${item.page.preview?.label ?? item.page.id}`, pageId: item.page.id, round: item.meta.round })
        return { ok: true, revision: applied.revision }
      }
      case 'promote': {
        if (interactive && decision?.promoted && decision.pageId === input.pageId && project.pages.some((page) => page.id === input.pageId && !page.preview)) {
          return { ok: true, revision: project.revision, pageId: decision.pageId, ...workflowInfo(project) }
        }
        const item = find(input.pageId)
        if (interactive && decision?.pageId !== item.page.id) throw new DesignError('DESIGN_DECISION_REQUIRED', 'Promote the candidate the user confirmed or explicitly delegated.', workflowInfo(project))
        const source = item.meta.sourcePageId ? project.pages.find((page) => page.id === item.meta.sourcePageId) : undefined
        const replace = input.replaceSource ?? interactive
        const operations: Record<string, unknown>[] = [{ op: 'update_page', pageId: item.page.id, preview: null, name: source && replace ? source.name : item.page.name.replace(/^Candidate [A-Z] — /, '') }]
        if (source && replace) {
          operations.push({ op: 'move_page', pageId: item.page.id, index: project.pages.indexOf(source) }, { op: 'remove_page', pageId: source.id })
        }
        const applied = await this.commitOperations({ project: dir, operations, actor, summary: `Promoted candidate ${item.page.preview?.label ?? item.page.id}`, ...rev }, (updated) => {
          if (interactive) updated.workflow!.decision!.promoted = true
        })
        return { ...applied, pageId: item.page.id, ...(source && replace ? { replaced: source.id } : {}) }
      }
      case 'remove': {
        const targets = all.filter((item) => (!input.round || item.meta.round === input.round) && (!input.status || item.meta.status === input.status) && (!input.pageId || item.page.id === input.pageId))
        if (targets.length === 0) return { ok: true, removed: [] }
        if (interactive && targets.some((item) => item.page.id === decision?.pageId)) throw new DesignError('DESIGN_ALREADY_CONFIRMED', 'Start a new round before removing a confirmed direction.')
        const applied = await this.applyOperations({ project: dir, operations: targets.map((item) => ({ op: 'remove_page', pageId: item.page.id })), actor, summary: `Removed ${targets.length} candidate page(s)`, ...rev })
        return { ok: true, revision: applied.revision, removed: targets.map((item) => item.page.id) }
      }
      case 'mix': {
        const from = (input.mix?.from ?? []).map((id) => find(id))
        if (from.length < 1) throw new DesignError('INVALID_INPUT', 'mix.from lists the candidate pages to combine.')
        const pick = (key: 'composition' | 'artDirection' | 'presentation', value?: string) => {
          if (!value) return from[0]!.meta.combo[key]
          const source = from.find((item) => item.page.id === value)
          return (source ? source.meta.combo[key] : value) as never
        }
        const secondary = input.mix?.secondaryArtDirection
        const compositionCandidate = from.find((item) => item.page.id === input.mix?.composition)
        const layoutChoice = input.mix?.deviceLayout
        const layout = typeof layoutChoice === 'string'
          ? all.find((item) => item.page.id === layoutChoice)?.meta.combo.deviceLayout ?? { id: layoutChoice as DeviceLayout['id'] }
          : layoutChoice ?? (compositionCandidate ?? from[0]!)?.meta.combo.deviceLayout
        const combo = {
          ...(layout ? { deviceLayout: layout } : {}),
          composition: pick('composition', input.mix?.composition),
          artDirection: pick('artDirection', input.mix?.artDirection),
          presentation: pick('presentation', input.mix?.presentation),
          ...(secondary ? { secondaryArtDirection: (from.find((item) => item.page.id === secondary)?.meta.combo.artDirection ?? secondary) as never } : {}),
          visualStyles: typeof input.mix?.visualStyles === 'string' ? find(input.mix.visualStyles).meta.combo.visualStyles : input.mix?.visualStyles ?? from[0]!.meta.combo.visualStyles,
        }
        const base = from[0]!
        const sourcePage = base.meta.sourcePageId && project.pages.some((page) => page.id === base.meta.sourcePageId) ? base.meta.sourcePageId : base.page.id
        const result = await this.generateCandidates({ project: dir, pageId: sourcePage, combos: [combo as ComboInput], createdBy: channel === 'studio' ? 'studio' : 'ai', ...(input.note ? { rationales: [input.note] } : {}), ...rev }, base.page)
        if (by === 'user') await this.addFeedback({ project: dir, author: 'user', kind: 'mix', text: input.note ?? `Mixed ${from.map((item) => item.page.preview?.label ?? item.page.id).join(' + ')}`, candidateIds: from.map((item) => item.page.id), payload: { combo }, status: 'open' })
        return result
      }
    }
  }

  async manageHistory(input: { project: string; action: 'list' | 'undo' | 'redo' | 'restore'; revision?: number; expectedRevision?: number; actor?: Actor; limit?: number }) {
    const dir = this.resolveProjectDir(input.project)
    if (input.action === 'list') {
      const { project } = await this.load(dir)
      const index = await readIndex(dir)
      const state = stateOf(index, project.revision)
      const canUndo = index.entries.find((entry) => entry.revision === state)?.parent !== undefined
      return {
        projectId: project.id,
        revision: project.revision,
        canUndo,
        canRedo: index.redo.length > 0,
        entries: [...index.entries].reverse().slice(0, Math.max(1, Math.min(input.limit ?? 50, 200))),
        note: 'undo/redo/restore never delete history: they save an earlier state as a new revision. Asset permissions are not rolled back.',
      }
    }
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      if (input.expectedRevision !== undefined && input.expectedRevision !== project.revision) {
        throw new DesignError('REVISION_CONFLICT', `Project is at revision ${project.revision}, expected ${input.expectedRevision}.`, { currentRevision: project.revision })
      }
      const index = await readIndex(dir)
      const state = stateOf(index, project.revision)
      let target: number
      let redo = [...index.redo]
      if (input.action === 'undo') {
        const parent = index.entries.find((entry) => entry.revision === state)?.parent
        if (parent === undefined) throw new DesignError('NOTHING_TO_UNDO', 'There is no earlier recorded state to go back to.')
        target = stateOf(index, parent)
        redo.push(state)
      } else if (input.action === 'redo') {
        const next = redo.pop()
        if (next === undefined) throw new DesignError('NOTHING_TO_REDO', 'Nothing was undone since the last change.')
        target = next
      } else {
        if (input.revision === undefined) throw new DesignError('INVALID_INPUT', 'restore needs revision.')
        target = input.revision
        redo = []
      }
      const snapshot = await readSnapshot(dir, target)
      const restored = restoredProject(project, snapshot, `${input.action} → content of revision ${target}`)
      try {
        assertConsistent(restored, this.config.limits)
      } catch (error) {
        if (error instanceof DesignError && error.code === 'PROTECTION_VIOLATION') {
          throw new DesignError('PROTECTION_VIOLATION', `Revision ${target} used an effect the current permissions no longer allow (permissions are not rolled back): ${error.message}`, error.details)
        }
        throw error
      }
      await saveProject(dir, restored)
      await recordRevision(dir, project, restored, { actor: input.actor ?? 'ai', kind: input.action as 'undo' | 'redo' | 'restore', summary: `${input.action === 'restore' ? 'Restored' : input.action === 'undo' ? 'Undo:' : 'Redo:'} revision ${target}`, restoredFrom: target, keepRedo: true })
      await setRedo(dir, redo)
      return { ok: true, revision: restored.revision, restoredFrom: target, canRedo: redo.length > 0 }
    })
  }

  /** A stored revision of the project (read-only), e.g. to preview it in Studio. */
  async readRevision(input: { project: string; revision: number }) {
    const dir = this.resolveProjectDir(input.project)
    return { dir, project: await readSnapshot(dir, input.revision) }
  }

  async addFeedback(input: { project: string; author: 'user' | 'ai'; kind: FeedbackItem['kind']; text: string; pageId?: string; round?: string; candidateIds?: string[]; payload?: Record<string, unknown>; status?: FeedbackItem['status']; designRevision?: number }) {
    const dir = this.resolveProjectDir(input.project)
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      const state = await readCollab(dir)
      const { project: _p, ...fields } = input
      const item = newFeedback({ ...fields, designRevision: input.designRevision ?? project.revision })
      state.feedback.push(item)
      await writeCollab(dir, state)
      return { item, collabRevision: state.revision }
    })
  }

  /** "Continue with AI": marks the user's open items as handed off and returns the phrase to paste. */
  async handOffToAi(input: { project: string; note?: string }) {
    const dir = this.resolveProjectDir(input.project)
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      const state = await readCollab(dir)
      let count = 0
      for (const item of state.feedback) if (item.author === 'user' && item.status === 'open' && !item.handedOff) { item.handedOff = true; count += 1 }
      state.feedback.push(newFeedback({ author: 'user', kind: 'continue', text: input.note?.trim() || 'Continue with my feedback.', handedOff: true, designRevision: project.revision }))
      await writeCollab(dir, state)
      return { handedOff: count + 1, collabRevision: state.revision, phrase: continuePhrase(project.name, dir) }
    })
  }

  async getStudioFeedback(input: { project: string; status?: 'open' | 'all'; since?: number; waitSeconds?: number }) {
    const dir = this.resolveProjectDir(input.project)
    const deadline = Date.now() + Math.max(0, Math.min(input.waitSeconds ?? 0, 55)) * 1000
    let state = await readCollab(dir)
    while (Date.now() < deadline && (input.since === undefined ? !state.feedback.some((item) => item.status === 'open' && item.author === 'user') : state.revision <= input.since)) {
      await new Promise((resolve) => setTimeout(resolve, 500))
      state = await readCollab(dir)
    }
    const { project } = await this.load(dir)
    const items = state.feedback.filter((item) => (input.status === 'all' ? true : item.status === 'open' && item.author === 'user'))
    const selected = this.candidatesOf(project).filter((item) => item.meta.status === 'selected').map((item) => ({ pageId: item.page.id, label: item.page.preview?.label, round: item.meta.round, combo: item.meta.combo }))
    return {
      projectId: project.id,
      designRevision: project.revision,
      collabRevision: state.revision,
      open: state.feedback.filter((item) => item.status === 'open' && item.author === 'user').length,
      handedOff: state.feedback.some((item) => item.status === 'open' && item.handedOff),
      items,
      selectedCandidates: selected,
      art: project.visualSystem?.art ?? null,
      ...workflowInfo(project),
      howTo: 'Act on each open item (they reference pages, candidates and the design revision they were written against), then resolve_studio_feedback with a short note for each. A "continue" item means the user handed off and expects you to proceed. Pass since=collabRevision (and waitSeconds) to wait for the next change.',
    }
  }

  async resolveStudioFeedback(input: { project: string; items: { id: string; status: 'acknowledged' | 'resolved'; note?: string }[]; by?: 'user' | 'ai' }) {
    const dir = this.resolveProjectDir(input.project)
    return this.withLock(dir, async () => {
      const state = await readCollab(dir)
      const missing: string[] = []
      for (const change of input.items) {
        const item = state.feedback.find((candidate) => candidate.id === change.id)
        if (!item) { missing.push(change.id); continue }
        item.status = change.status
        item.resolution = { at: new Date().toISOString(), by: input.by ?? 'ai', ...(change.note ? { note: change.note.slice(0, 1000) } : {}) }
      }
      await writeCollab(dir, state)
      return { ok: missing.length === 0, collabRevision: state.revision, ...(missing.length > 0 ? { missing } : {}) }
    })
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
    screenDisplay?: ScreenDisplay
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
      ...(input.screenDisplay ? { screenDisplay: input.screenDisplay } : {}),
      brand,
      visualSystem: project?.visualSystem ?? null,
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
      ...(project?.visualSystem ? { visualSystem: `Colors, fonts and device treatment come from the saved visualSystem (${project.visualSystem.direction}${project.visualSystem.styles.length ? `: ${project.visualSystem.styles.join('+')}` : ''}); composition is unchanged.` } : {}),
      variants: withPage,
      ...(applied ? { applied } : {}),
      usage: 'Pass a variant\'s operations to apply_operations (pageId filled in when you gave one), then adjust freely. No remote model is called and no pixels are generated.',
    }
  }

  // ---------------------------------------------------------------------------
  // 6. apply_operations
  // ---------------------------------------------------------------------------

  async applyOperations(input: { project: string; operations: unknown[]; expectedRevision?: number; actor?: Actor; summary?: string }) {
    return this.commitOperations(input)
  }

  private assertRevision(project: Project, expectedRevision?: number) {
    if (expectedRevision !== undefined && expectedRevision !== project.revision) {
      throw new DesignError('REVISION_CONFLICT', `Project is at revision ${project.revision}, expected ${expectedRevision}. Re-read the project and apply your change again.`, { currentRevision: project.revision })
    }
  }

  private async commitOperations(
    input: { project: string; operations: unknown[]; expectedRevision?: number; actor?: Actor; summary?: string },
    updateWorkflow?: (project: Project) => void,
  ) {
    const dir = this.resolveProjectDir(input.project)
    return this.withLock(dir, async () => {
      const { project } = await this.load(dir)
      this.assertRevision(project, input.expectedRevision)
      if (isInteractive(project) && !updateWorkflow) {
        const candidates = new Set(this.candidatesOf(project).map(({ page }) => page.id))
        const promotion = input.operations.some((raw) => {
          const op = raw as { op?: string; pageId?: string; preview?: unknown } | null
          return op && (op.op === 'update_page' || op.op === 'duplicate_page') && op.preview !== undefined && candidates.has(op.pageId ?? '')
        })
        if (promotion) throw new DesignError('CANDIDATE_PREVIEW_ONLY', 'Use manage_candidates to change candidate status or promote the confirmed option.')
      }
      const result = applyOperations(project, input.operations, this.config.limits)
      updateWorkflow?.(result.project)
      await saveProject(dir, result.project)
      await recordRevision(dir, project, result.project, { actor: input.actor ?? 'ai', summary: input.summary ?? result.results.map((item) => item.summary).slice(0, 4).join(' ') + (result.results.length > 4 ? ` (+${result.results.length - 4} more)` : '') })
      const lookup = assetLookup(result.project)
      const changed = result.project.pages.filter((page) => result.changedPages.includes(page.id))
      return {
        ok: true,
        revision: result.project.revision,
        ...workflowInfo(result.project),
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
          displayScale: polygon && asset ? round(Math.hypot(polygon[1]!.x - polygon[0]!.x, polygon[1]!.y - polygon[0]!.y) / Math.max(1, asset.width * (layer.type === 'image' ? layer.crop?.width ?? 1 : 1))) : undefined,
          aspectPreserved: layer.type === 'device' || (layer.type === 'image' && layer.fit !== 'fill'),
          ...(layer.type === 'device' ? deviceDisplayInfo(deviceGeometryFor(layer, lookup), effectiveScreenRadius(flat, lookup)) : {}),
        }
      }
      return base
    })
  }

  // ---------------------------------------------------------------------------
  // 7. inspect_design
  // ---------------------------------------------------------------------------

  async inspectDesign(input: { project: string; pageId?: string; measure?: boolean; layerIds?: string[] }) {
    const { dir, project: stored } = await this.load(input.project)
    // Everything below reads the drawn view (inherited screen display resolved); stored is never modified.
    const project = effectiveProject(stored)
    const storedPage = (id: string) => stored.pages.find((page) => page.id === id)!
    let pages = this.pagesOf(project, input.pageId ? [input.pageId] : undefined)
    const wanted = input.layerIds && input.layerIds.length > 0 ? new Set(input.layerIds) : undefined
    if (wanted) {
      const lookup = assetLookup(project)
      const present = new Set<string>()
      pages = pages.filter((page) => {
        const ids = flattenLayers(page, lookup).map((flat) => flat.layer.id).filter((id) => wanted.has(id))
        ids.forEach((id) => present.add(id))
        return ids.length > 0
      })
      const missing = [...wanted].filter((id) => !present.has(id))
      if (missing.length > 0) throw new DesignError('LAYER_NOT_FOUND', `Layer(s) ${missing.join(', ')} not found${input.pageId ? ` on page ${input.pageId}` : ''}.`)
    }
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
      if (wanted) {
        const lookup = assetLookup(project)
        const specs = new Map(flattenLayers(page, lookup).filter((flat) => wanted.has(flat.layer.id)).map((flat) => [flat.layer.id, flat.layer]))
        out.push({
          page: this.pageSummary(project, page),
          layers: this.describeLayers(project, page, render).filter((layer) => wanted.has(layer['id'] as string))
            .map((layer): Record<string, unknown> => ({ ...layer, spec: stripChildren(specs.get(layer["id"] as string)) })),
          overlaps: overlapsOf(project, page, render).filter((item) => wanted.has(item.above) || wanted.has(item.below)),
          issues: issues.filter((issue) => issue.layerId !== undefined && wanted.has(issue.layerId)),
          screenPresentation: presentationReport(stored, storedPage(page.id), { issues }).filter((entry) => wanted.has(entry.layerId)),
          ...(measureError ? { measureError } : {}),
        })
        continue
      }
      out.push({
        page: { ...this.pageSummary(project, page), backgroundSpec: page.background },
        layers: this.describeLayers(project, page, render),
        overlaps: overlapsOf(project, page, render),
        issues,
        screenPresentation: presentationReport(stored, storedPage(page.id), { issues }),
        ...(measureError ? { measureError } : {}),
      })
    }
    return {
      projectId: project.id,
      revision: project.revision,
      ...workflowInfo(stored),
      pages: out,
      ...(!wanted ? {
        brand: project.brand, visualSystem: project.visualSystem,
        assets: project.assets.map((asset) => this.assetSummary(asset)), screenDisplayPrecedence: SCREEN_DISPLAY_GUIDE.precedence,
      } : {}),
    }
  }

  // ---------------------------------------------------------------------------
  // 8. render_preview
  // ---------------------------------------------------------------------------

  async renderPreview(input: { project: string; pageIds?: string[]; mode?: 'full' | 'layout'; returnImage?: 'none' | 'layout' | 'full'; userConsent?: string; comparisonSheet?: boolean; maxSide?: number }) {
    const started = performance.now()
    const { dir, project: stored } = await this.load(input.project)
    const project = effectiveProject(stored)
    const active = activeCandidates(project)
    const choose = isInteractive(project) && !project.workflow?.decision && active.length > 0
    const pages = this.pagesOf(project, input.pageIds?.length ? input.pageIds : choose ? active.map((page) => page.id) : undefined)
    if (pages.length > this.config.limits.maxPagesPerExport) throw new DesignError('TOO_MANY_PAGES', `At most ${this.config.limits.maxPagesPerExport} pages per call.`)
    const returnImage = input.returnImage ?? 'none'
    if (returnImage === 'full') {
      if (!this.config.allowImageReturn) throw new DesignError('IMAGE_RETURN_DISABLED', 'This server was started with image return disabled.')
      if (!input.userConsent || input.userConsent.trim().length < 3) {
        throw new DesignError('CONSENT_REQUIRED', 'returnImage "full" sends the complete design (including screenshots) to the MCP client, which may upload it to a remote model. Ask the user first and pass their words in userConsent.')
      }
    }
    const mode = input.mode ?? 'full'
    const sheet = (input.comparisonSheet ?? choose) && pages.length >= 2
    const verified = new Map<string, Promise<Buffer>>()
    type PreviewJob = { page: PageT; mode: 'full' | 'layout'; maxSide?: number; key: string }
    const job = (page: PageT, htmlMode: PreviewJob['mode']): PreviewJob => {
      const side = input.maxSide ?? (isInteractive(stored) && page.preview?.candidate ? this.config.limits.candidatePreviewMaxSide ?? 960 : undefined)
      const maxSide = side === undefined ? undefined : Math.min(2048, Math.max(64, Math.round(side)))
      return { page, mode: htmlMode, ...(maxSide === undefined ? {} : { maxSide }), key: JSON.stringify([dir, project.revision, page.id, htmlMode, maxSide]) }
    }
    const fullJobs = pages.map((page) => job(page, mode))
    const layoutJobs = returnImage === 'layout' && mode !== 'layout' ? pages.map((page) => job(page, 'layout')) : []
    const jobs = [...fullJobs, ...layoutJobs]
    const rendered = new Map<string, PromiseSettledResult<RenderOutput>>()
    const pending: PreviewJob[] = []
    let cacheHits = 0
    let renderMs = 0
    for (const item of jobs) {
      const hit = this.candidateRenders.get(item.key)
      if (!hit) { pending.push(item); continue }
      try {
        const ids = referencedAssetIds(project, [item.page])
        await Promise.all(project.assets.filter((asset) => ids.has(asset.id)).map((asset) => verifiedAsset(verified, dir, asset)))
        rendered.set(item.key, { status: 'fulfilled', value: hit })
        cacheHits += 1
      } catch (reason) {
        rendered.set(item.key, { status: 'rejected', reason })
        this.candidateRenders.delete(item.key)
      }
    }
    if (pending.length) {
      const requests = pending.map(({ page, mode: htmlMode, maxSide }): RenderRequest => ({
        projectDir: dir, project, page, html: { mode: htmlMode }, screenshot: true, measure: true, checkFonts: true,
        ...(maxSide === undefined ? {} : { maxSide }),
      }))
      const outputs = await this.renderer.renderBatch(requests, verified)
      pending.forEach((item, i) => {
        const output = outputs[i]!
        rendered.set(item.key, output)
        if (output.status === 'fulfilled') renderMs += output.value.durationMs
        if (item.page.preview?.candidate && item.maxSide !== undefined && output.status === 'fulfilled') {
          this.candidateRenders.set(item.key, output.value)
          if (this.candidateRenders.size > 16) this.candidateRenders.delete(this.candidateRenders.keys().next().value!)
        }
      })
    }
    const results = []
    const images: { data: string; mimeType: string; pageId: string; kind: 'layout' | 'full' }[] = []
    const saved: SheetItem[] = []
    const savedIds = new Set<string>()
    const returned: (SheetItem & { pageId: string })[] = []
    const previewFailures: { pageId: string; mode: string; code: string; message: string }[] = []
    const failure = (reason: unknown, pageId: string, failedMode: string) => previewFailures.push({
      pageId, mode: failedMode, code: reason instanceof DesignError ? reason.code : 'RENDER_FAILED', message: (reason as Error).message,
    })
    for (const [index, { page, key, maxSide }] of fullJobs.entries()) {
      const output = rendered.get(key)!
      if (output.status === 'rejected') {
        if (!page.preview?.candidate) throw output.reason
        failure(output.reason, page.id, mode)
        continue
      }
      const render = output.value
      const file = path.join(dir, 'previews', `${safeName(page.name)}-${page.id}-r${project.revision}${maxSide ? `-s${maxSide}` : ''}${mode === 'layout' ? '-layout' : ''}.png`)
      await fs.mkdir(path.dirname(file), { recursive: true })
      await fs.writeFile(file, render.png!)
      saved.push({ label: sheetLabel(page), png: render.png! })
      savedIds.add(page.id)
      const issues = validatePage(project, page, { render })
      results.push({
        pageId: page.id,
        file,
        mode,
        width: render.width,
        height: render.height,
        canvasWidth: page.width,
        canvasHeight: page.height,
        renderMs: render.durationMs,
        layers: this.describeLayers(project, page, render),
        fonts: render.fonts,
        summary: summarizeIssues(issues),
        issues,
        screenPresentation: presentationReport(stored, stored.pages.find((p) => p.id === page.id)!, { issues, previewScale: Math.max(render.width, render.height) / Math.max(page.width, page.height) }),
      })
      if (returnImage !== 'none') {
        const alternate = layoutJobs[index]
        const client = alternate ? rendered.get(alternate.key)! : output
        if (client.status === 'rejected') failure(client.reason, page.id, 'layout')
        else returned.push({ label: sheetLabel(page), png: client.value.png!, pageId: page.id })
      }
    }
    let comparison: { file: string; width: number; height: number; pages: string[] } | undefined
    let comparisonFailure: string | undefined
    let clientSheet: Buffer | undefined
    if (sheet) {
      try {
        if (saved.length < 2) throw new Error('At least two previews must render to build a comparison.')
        const built = await comparisonSheet(saved)
        const file = path.join(dir, 'previews', `compare-${seedOf(fullJobs.map(({ key }) => key).join('|')).toString(36)}-r${project.revision}${mode === 'layout' ? '-layout' : ''}.png`)
        await fs.writeFile(file, built.png)
        comparison = { file, width: built.width, height: built.height, pages: results.map((item) => item.pageId) }
        if (returnImage !== 'none' && returned.length >= 2) clientSheet = layoutJobs.length ? (await comparisonSheet(returned)).png : built.png
      } catch (error) {
        comparisonFailure = `${(error as Error).message} Use the individual previews, retry render_preview, or continue in chat.`
      }
    }
    if (returnImage !== 'none') {
      for (const item of clientSheet ? [{ pageId: 'comparison', png: clientSheet }] : returned) {
        const max = this.config.limits.previewMaxSide
        const scaled = await sharp(item.png).resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true }).png().toBuffer()
        images.push({ data: scaled.toString('base64'), mimeType: 'image/png', pageId: item.pageId, kind: returnImage })
      }
    }
    const ready = choose && active.every((page) => savedIds.has(page.id)) && mode === 'full'
    if (ready || returnImage === 'full') {
      await this.withLock(dir, async () => {
        const fresh = (await this.load(dir)).project
        if (ready && fresh.revision === project.revision && fresh.workflow) fresh.workflow.previewRevision = fresh.revision
        if (returnImage === 'full') fresh.audit.push({ at: new Date().toISOString(), action: 'full_preview_returned', detail: `pages ${pages.map((p) => p.id).join(', ')}; consent: ${input.userConsent!.slice(0, 300)}` })
        await saveProject(dir, fresh)
      })
    }
    return {
      result: {
        projectId: project.id,
        revision: project.revision,
        previews: results,
        ...workflowInfo(stored, ready),
        timingMs: { preview: Math.round(performance.now() - started), render: renderMs, cacheHits },
        ...(previewFailures.length ? { previewFailures } : {}),
        ...(comparisonFailure ? { comparisonFailure } : {}),
        ...(comparison ? { comparisonSheet: comparison } : {}),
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
  // 8b. preview_screen_display
  // ---------------------------------------------------------------------------

  /** Real-render zoom comparison of the screen display modes for one device. Writes one sheet to previews/. */
  async previewScreenDisplay(input: { project: string; pageId?: string; layerId?: string }) {
    const { dir, project } = await this.load(input.project)
    const preview = await previewScreenDisplay(this.renderer, dir, project, input)
    const sheet = await displayPreviewSheet(preview)
    const file = path.join(dir, 'previews', `screen-display-${preview.layerId}-r${project.revision}.png`)
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, sheet)
    const { panels, ...rest } = preview
    return {
      ...rest,
      sheet: file,
      panels: panels.map(({ png: _png, ...panel }) => panel),
      cornerContentMeaning: {
        plain: 'The corners real device corners would hide are plain background: "rounded" hides nothing meaningful.',
        'some-content': 'A little content sits in the corners: "rounded" hides small details; check the sheet.',
        content: 'Visible content sits in the corners: "rounded" would hide it. Prefer "preserve" or "rectangle".',
      }[preview.cornerContent.verdict],
      guide: SCREEN_DISPLAY_GUIDE,
      howToApply: 'Show the user the sheet path and the plain explanation, recommend one mode with a reason, then save their answer with apply_operations → set_screen_display {scope:"project"|"page"|"layer", mode, source:"user"|"ai", reason}. "rounded" on a protected screenshot also needs set_asset_protection {grant:{effect:"cornerRadius", authorization:"<user words>"}} — ask separately; choosing the mode is not permission.',
    }
  }

  // ---------------------------------------------------------------------------
  // 9. validate_design
  // ---------------------------------------------------------------------------

  async validateDesign(input: { project: string; pageIds?: string[]; pixelCheck?: boolean }) {
    const { dir, project: stored } = await this.load(input.project)
    const project = effectiveProject(stored)
    const requested = this.pagesOf(project, input.pageIds)
    const pages = isInteractive(project) && !input.pageIds?.length ? requested.filter((page) => !page.preview) : requested
    let workflowIssue: Issue | undefined
    try {
      checkWorkflowExport(stored, pages)
    } catch (error) {
      if (!(error instanceof DesignError)) throw error
      workflowIssue = { severity: 'error', code: error.code, message: error.message }
    }
    const integrity = workflowIssue ? [] : await checkAssetFiles(dir, project, referencedAssetIds(project, pages))
    const issues: Issue[] = workflowIssue ? [workflowIssue] : integrityIssues(integrity)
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
    if (stored.workflow && summary.errors === 0 && input.pixelCheck !== false && !input.pageIds?.length) {
      await this.withLock(dir, async () => {
        const { project: fresh } = await this.load(dir)
        if (fresh.revision !== project.revision || !fresh.workflow) return
        fresh.workflow.validatedRevision = fresh.revision
        await saveProject(dir, fresh)
        stored.workflow!.validatedRevision = fresh.revision
      })
    }
    const screenPresentation = Object.fromEntries(pages.map((page) => [page.id, presentationReport(stored, stored.pages.find((p) => p.id === page.id)!, { integrity, fidelity: fidelity[page.id] ?? [], issues: issues.filter((issue) => issue.pageId === page.id) })]))
    return {
      projectId: project.id,
      revision: project.revision,
      exportReady: summary.errors === 0,
      ...workflowInfo(stored),
      summary,
      issues,
      assetIntegrity: integrity,
      fidelity,
      screenPresentation,
      ...mismatchNotice(screenPresentation),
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
    const started = performance.now()
    const { dir, project: stored } = await this.load(input.project)
    const project = effectiveProject(stored)
    const explicit = Boolean(input.pageIds && input.pageIds.length > 0)
    const candidates = this.pagesOf(project, input.pageIds)
    // Direction previews are working material: exported only when named explicitly.
    const pages = explicit ? candidates : candidates.filter((page) => !page.preview)
    const skippedPreviews = explicit ? [] : candidates.filter((page) => page.preview).map((page) => page.id)
    checkWorkflowExport(stored, pages)
    if (pages.length === 0) {
      throw new DesignError('NO_PAGES', skippedPreviews.length > 0
        ? `Nothing to export: every page is a direction preview (${skippedPreviews.join(', ')}). Promote the chosen one with update_page {preview:null}, or name it in pageIds.`
        : 'Nothing to export: the project has no pages.')
    }
    if (pages.length > this.config.limits.maxPagesPerExport) throw new DesignError('TOO_MANY_PAGES', `At most ${this.config.limits.maxPagesPerExport} pages per export.`)
    const formats = new Set(input.formats ?? ['png'])
    const outDir = input.outputDir
      ? this.guard.resolve(input.outputDir, 'output')
      : path.join(dir, 'exports', input.overwrite ? 'latest' : `${timestamp()}-r${project.revision}-${newId('out', 6).slice(4)}`)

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
    const screenPresentation = Object.fromEntries(rendered.map((item) => [item.page.id, presentationReport(stored, stored.pages.find((p) => p.id === item.page.id)!, { integrity, fidelity: item.fidelity, issues: item.issues })]))
    const reportFile = path.join(outDir, EXPORT_REPORT)
    planned.push({ file: reportFile, data: Buffer.alloc(0) })

    return this.withLock(dir, async () => {
      const { project: fresh } = await this.load(dir)
      this.assertRevision(fresh, project.revision)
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
        if (item.file === reportFile) continue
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
        await copyProject(dir, stored, projectCopy)
        files.push({ path: projectCopy, format: 'project', bytes: 0 })
      }
      const report = {
        generator: 'shotluma-design-mcp',
        projectId: project.id,
        projectName: project.name,
        revision: project.revision,
        exportedAt: new Date().toISOString(),
        files: files.map((file) => ({ ...file, path: path.basename(file.path) })),
        assetIntegrity: integrity,
        screenPresentation,
        warnings: rendered.flatMap((item) => item.issues.filter((issue) => issue.severity === 'warning')),
        designDecisionSummary: workflowInfo(stored).designDecisionSummary,
        timingMs: { export: Math.round(performance.now() - started) },
      }
      const reportData = Buffer.from(`${JSON.stringify(report, null, 2)}\n`)
      await fs.writeFile(reportFile, reportData)
      fresh.audit.push({ at: new Date().toISOString(), action: 'export', detail: `${files.length} file(s) to ${outDir} (revision ${project.revision})` })
      if (fresh.workflow) fresh.workflow.exportedRevision = fresh.revision
      await saveProject(dir, fresh)
      return {
        projectId: project.id,
        revision: project.revision,
        outputDir: outDir,
        projectPath: dir,
        ...workflowInfo(fresh),
        timingMs: report.timingMs,
        files,
        ...(skippedPreviews.length > 0 ? { skippedPreviewPages: skippedPreviews } : {}),
        checks: {
          assetIntegrity: integrity,
          fidelity: Object.fromEntries(rendered.map((item) => [item.page.id, item.fidelity])),
          warnings: rendered.flatMap((item) => item.issues.filter((issue) => issue.severity === 'warning')),
        },
        screenPresentation,
        ...mismatchNotice(screenPresentation),
        report: reportFile,
      }
    })
  }
}

const round = (value: number) => Math.round(value * 100) / 100

/** Full stored layer object for targeted edits; group children are summarized by id. */
const stripChildren = (layer: Layer | undefined) => {
  if (!layer || layer.type !== 'group') return layer
  const { children, ...rest } = layer
  return { ...rest, childIds: children.map((child) => child.id) }
}

const TRASH_DIR = '.shotluma-trash'
const EXPORT_REPORT = 'shotluma-export-report.json'

/** Top-level notice when any screenshot is drawn differently from what was requested. */
function mismatchNotice(report: Record<string, PresentationEntry[]>): { screenDisplayNotice?: string } {
  const mismatches = Object.values(report).flat().filter((entry) => !entry.matchesRequest)
  if (mismatches.length === 0) return {}
  return { screenDisplayNotice: `Tell the user: ${mismatches.map((entry) => `${entry.layerId}: ${entry.mismatch}`).join(' ')} To get the requested look, ask the user for the cornerRadius permission for that screenshot (set_asset_protection), or use "preserve".` }
}
const MAX_LISTED_PROJECTS = 200
const MAX_VISITED_DIRS = 5000

/** Lightweight summary of a project folder without loading assets or validating hashes. */
async function projectSummaryAt(dir: string): Promise<Record<string, unknown>> {
  try {
    const raw = JSON.parse(await fs.readFile(path.join(dir, DESIGN_FILE), 'utf8')) as Record<string, unknown>
    const pages = Array.isArray(raw['pages']) ? raw['pages'] as { preview?: unknown }[] : []
    const visual = raw['visualSystem'] as { name?: string; styles?: string[]; direction?: string } | null | undefined
    return {
      projectPath: dir,
      projectId: raw['id'],
      name: raw['name'],
      schemaVersion: raw['schemaVersion'],
      revision: raw['revision'],
      updatedAt: raw['updatedAt'],
      pages: pages.filter((page) => !page.preview).length,
      previewPages: pages.filter((page) => page.preview).length,
      assets: Array.isArray(raw['assets']) ? raw['assets'].length : 0,
      ...(visual ? { visualSystem: visual.name ?? `${visual.direction}${visual.styles?.length ? `: ${visual.styles.join('+')}` : ''}` } : {}),
    }
  } catch (error) {
    return { projectPath: dir, readable: false, error: (error as Error).message.slice(0, 200) }
  }
}

type SheetItem = { label: string; png: Buffer }

const sheetLabel = (page: PageT) => page.preview?.label ?? (page.preview ? `${page.name} · ${page.preview.direction}` : page.name)

const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Side-by-side comparison of already rendered pages (pure pixel compositing of the renderer's
 * output, scaled down): one file the user can open in any client to compare directions.
 */
async function comparisonSheet(items: SheetItem[]): Promise<{ png: Buffer; width: number; height: number }> {
  const cellHeight = 960
  const gap = 48
  const pad = 56
  const labelHeight = 72
  const cells = await Promise.all(items.map(async (item) => {
    const resized = await sharp(item.png).resize({ height: cellHeight, fit: 'inside' }).png().toBuffer({ resolveWithObject: true })
    return { ...item, data: resized.data, width: resized.info.width, height: resized.info.height }
  }))
  const width = pad * 2 + cells.reduce((sum, cell) => sum + cell.width, 0) + gap * (cells.length - 1)
  const height = pad * 2 + labelHeight + cellHeight
  const composites: { input: Buffer; left: number; top: number }[] = []
  let x = pad
  for (const [index, cell] of cells.entries()) {
    const label = (/^[A-Z] · /.test(cell.label) ? cell.label : `${String.fromCharCode(65 + (index % 26))} · ${cell.label}`).slice(0, 80)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cell.width}" height="${labelHeight}"><text x="0" y="${labelHeight * 0.62}" font-family="sans-serif" font-size="30" font-weight="600" fill="#1f2328">${escapeXml(label)}</text></svg>`
    composites.push({ input: Buffer.from(svg), left: x, top: pad })
    composites.push({ input: cell.data, left: x, top: pad + labelHeight + Math.round((cellHeight - cell.height) / 2) })
    x += cell.width + gap
  }
  const png = await sharp({ create: { width, height, channels: 4, background: '#eceef1' } }).composite(composites).png().toBuffer()
  return { png, width, height }
}

function deviceDisplayInfo(g: ReturnType<typeof deviceGeometryFor>, radius: number) {
  return {
    screenDisplay: g.screenDisplay,
    screenCornerRadius: round(radius),
    ...(g.capped ? { screenCornerCapped: { requested: round(g.requestedContentRadius), applied: round(g.contentRadius), needs: 'cornerRadius grant (user authorization)' } } : {}),
  }
}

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
