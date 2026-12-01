/**
 * Structured, batch-atomic editing operations.
 *
 * `applyOperations` works on a deep copy of the project. Every operation is
 * applied in order, then the whole result is schema-validated, reference-checked
 * and policy-checked. Only a fully valid result is returned; any failure leaves
 * the original project untouched.
 */
import { z } from 'zod'
import type { Limits } from '../config.js'
import { DesignError } from '../errors.js'
import { deviceGeometryFor, deviceWidthForHeight, flattenLayers, screenAspectFor, sourceAspect, type AssetLookup } from './geometry.js'
import { newId } from './ids.js'
import { checkLayerPolicy, layerAssetId, type PolicyViolation } from './protection.js'
import { effectivePage } from '../presentation/screen-display.js'
import {
  Background, Brand, GRANTABLE_EFFECTS, Id, Layer, Page, PagePreview, Project, SCREEN_DISPLAYS, VisualSystem,
  type Asset, type GroupLayer, type Layer as LayerT, type Page as PageT, type Project as ProjectT,
} from './schema.js'

const Loose = z.record(z.string(), z.unknown())

export const Operation = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('add_page'),
    page: z.object({
      id: Id.optional(),
      name: z.string().min(1).max(120).optional(),
      width: z.number().int(),
      height: z.number().int(),
      background: Loose.optional(),
      preview: Loose.optional(),
    }),
    index: z.number().int().min(0).optional(),
  }),
  z.object({
    op: z.literal('duplicate_page'),
    pageId: Id,
    newPageId: Id.optional(),
    name: z.string().max(120).optional(),
    preview: Loose.nullable().optional().describe('Mark the copy as a direction preview ({direction,label?}) or clear the flag (null).'),
  }),
  z.object({
    op: z.literal('update_page'),
    pageId: Id,
    name: z.string().min(1).max(120).optional(),
    width: z.number().int().optional(),
    height: z.number().int().optional(),
    background: Loose.optional(),
    preview: Loose.nullable().optional().describe('{direction,label?} marks a direction preview; null promotes it to a normal page.'),
  }),
  z.object({ op: z.literal('remove_page'), pageId: Id }),
  z.object({ op: z.literal('move_page'), pageId: Id, index: z.number().int().min(0) }),
  z.object({ op: z.literal('set_background'), pageId: Id, background: Loose }),
  z.object({
    op: z.literal('add_layer'),
    pageId: Id,
    layer: Loose,
    parentId: Id.optional().describe('Group to insert into (coordinates become relative to the group).'),
    index: z.number().int().min(0).optional().describe('Paint position among siblings (0 = bottom). Default: top.'),
  }),
  z.object({ op: z.literal('update_layer'), pageId: Id, layerId: Id, patch: Loose }),
  z.object({ op: z.literal('remove_layer'), pageId: Id, layerId: Id }),
  z.object({
    op: z.literal('reorder_layer'),
    pageId: Id,
    layerId: Id,
    position: z.union([z.enum(['front', 'back', 'forward', 'backward']), z.number().int().min(0)]),
  }),
  z.object({
    op: z.literal('group_layers'),
    pageId: Id,
    layerIds: z.array(Id).min(1),
    groupId: Id.optional(),
    name: z.string().max(120).optional(),
  }),
  z.object({ op: z.literal('ungroup'), pageId: Id, groupId: Id }),
  z.object({
    op: z.literal('replace_asset'),
    fromAssetId: Id,
    toAssetId: Id,
    pageIds: z.array(Id).optional().describe('Limit replacement to these pages. Default: every page.'),
  }),
  z.object({ op: z.literal('set_brand'), brand: Loose.nullable() }),
  z.object({
    op: z.literal('set_visual_system'),
    visualSystem: Loose.nullable().optional().describe('Full visual system (replaces the current one), or null to clear it.'),
    patch: Loose.optional().describe('Deep-merge into the current visual system (objects merge, arrays replace, null deletes).'),
  }),
  z.object({
    op: z.literal('set_asset_protection'),
    assetId: Id,
    enabled: z.boolean().optional(),
    grant: z.object({ effect: z.enum(GRANTABLE_EFFECTS), authorization: z.string().min(3).max(500) }).optional(),
    revoke: z.enum(GRANTABLE_EFFECTS).optional(),
    authorization: z.string().min(3).max(500).optional().describe('Required when disabling protection.'),
  }),
  z.object({ op: z.literal('rename_project'), name: z.string().min(1).max(120) }),
  z.object({
    op: z.literal('set_screen_display'),
    scope: z.enum(['project', 'page', 'layer']),
    pageId: Id.optional().describe('Required for scope page/layer.'),
    layerId: Id.optional().describe('Device layer, required for scope layer.'),
    mode: z.enum(SCREEN_DISPLAYS).nullable().describe('null clears the choice so the level above applies.'),
    source: z.enum(['user', 'ai', 'art-direction']).default('ai').describe('user = the user chose it; ai = your recommendation.'),
    reason: z.string().max(300).optional().describe('Plain-language reason shown to the user.'),
  }).describe('Screen display preference. Never grants a protection effect.'),
])
export type Operation = z.infer<typeof Operation>

export type OperationResult = { index: number; op: string; summary: string; ids?: Record<string, string> }

export type ApplyResult = {
  project: ProjectT
  results: OperationResult[]
  /** Pages touched by the batch (for targeted re-rendering). */
  changedPages: string[]
}

const now = () => new Date().toISOString()
const clone = <T>(value: T): T => structuredClone(value)

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Deep merge for patches: objects merge, arrays/scalars replace, `null` deletes a key. */
export function deepMerge(target: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...target }
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete out[key]
    } else if (isPlainObject(value) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key] as Record<string, unknown>, value)
    } else {
      out[key] = value
    }
  }
  return out
}

const PREFIX: Record<string, string> = { image: 'img', text: 'txt', shape: 'shp', device: 'dev', group: 'grp' }

/** Assigns ids to a raw layer (and children) that lack them. */
function withIds(raw: Record<string, unknown>, taken: Set<string>): Record<string, unknown> {
  const out = { ...raw }
  if (typeof out['id'] !== 'string') {
    let id = newId(PREFIX[String(out['type'])] ?? 'ly')
    while (taken.has(id)) id = newId(PREFIX[String(out['type'])] ?? 'ly')
    out['id'] = id
  }
  taken.add(out['id'] as string)
  if (Array.isArray(out['children'])) {
    out['children'] = out['children'].map((child) => (isPlainObject(child) ? withIds(child, taken) : child))
  }
  return out
}

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown, what: string): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 8).map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    throw new DesignError('INVALID_INPUT', `Invalid ${what}: ${issues.join('; ')}`, issues)
  }
  return parsed.data
}

type Located = { list: LayerT[]; index: number; layer: LayerT; parent: GroupLayer | null }

function locate(layers: LayerT[], id: string, parent: GroupLayer | null = null): Located | null {
  for (let index = 0; index < layers.length; index += 1) {
    const layer = layers[index]!
    if (layer.id === id) return { list: layers, index, layer, parent }
    if (layer.type === 'group') {
      const found = locate(layer.children, id, layer)
      if (found) return found
    }
  }
  return null
}

function collectLayerIds(layers: LayerT[], into = new Set<string>()): Set<string> {
  for (const layer of layers) {
    into.add(layer.id)
    if (layer.type === 'group') collectLayerIds(layer.children, into)
  }
  return into
}

function walkLayers(layers: LayerT[], visit: (layer: LayerT) => void): void {
  for (const layer of layers) {
    visit(layer)
    if (layer.type === 'group') walkLayers(layer.children, visit)
  }
}

/** Writes derived geometry (device height) so design.json always shows true sizes. */
export function normalizeProject(project: ProjectT): void {
  const lookup = assetLookup(project)
  for (const page of project.pages) {
    // Heights follow the drawn (inherited) screen display, so stored sizes match the render.
    const drawn = new Map<string, LayerT>()
    walkLayers(effectivePage(project, page).layers, (layer) => drawn.set(layer.id, layer))
    walkLayers(page.layers, (layer) => {
      const view = drawn.get(layer.id)
      if (layer.type === 'device' && view?.type === 'device') layer.height = round3(deviceGeometryFor(view, lookup).height)
    })
  }
}

const round3 = (value: number) => Math.round(value * 1000) / 1000

export const assetLookup = (project: ProjectT): AssetLookup => {
  const map = new Map(project.assets.map((asset) => [asset.id, asset]))
  return (id) => map.get(id)
}

function getPage(project: ProjectT, pageId: string): PageT {
  const page = project.pages.find((candidate) => candidate.id === pageId)
  if (!page) throw new DesignError('PAGE_NOT_FOUND', `Page ${pageId} does not exist. Pages: ${project.pages.map((p) => p.id).join(', ') || '(none)'}.`)
  return page
}

function checkCanvas(width: number, height: number, limits: Limits) {
  if (width > limits.maxCanvasSide || height > limits.maxCanvasSide) {
    throw new DesignError('CANVAS_TOO_LARGE', `Canvas ${width}×${height} exceeds the maximum side of ${limits.maxCanvasSide}px.`)
  }
  if (width * height > limits.maxCanvasPixels) {
    throw new DesignError('CANVAS_TOO_LARGE', `Canvas ${width}×${height} exceeds ${limits.maxCanvasPixels} pixels.`)
  }
}

/** Applies a patch to an image/device layer so that a height-only change scales proportionally. */
function proportionalPatch(layer: LayerT, patch: Record<string, unknown>, lookup: AssetLookup): Record<string, unknown> {
  if (!('height' in patch) || 'width' in patch || typeof patch['height'] !== 'number') return patch
  const height = patch['height']
  if (layer.type === 'device') {
    const { height: _ignored, ...rest } = patch
    const merged = { ...layer, ...rest } as typeof layer
    return { ...rest, width: round3(deviceWidthForHeight(merged.frame, height, screenAspectFor(merged, lookup), merged.frameOptions)) }
  }
  if (layer.type === 'image' && layer.height === undefined) {
    const asset = lookup(layer.assetId)
    if (asset) {
      const { height: _ignored, ...rest } = patch
      return { ...rest, width: round3(height * sourceAspect(asset, layer.crop)) }
    }
  }
  return patch
}

export function applyOperations(input: ProjectT, rawOperations: unknown[], limits: Limits): ApplyResult {
  if (rawOperations.length === 0) throw new DesignError('INVALID_INPUT', 'operations must contain at least one operation.')
  if (rawOperations.length > limits.maxOperationsPerBatch) {
    throw new DesignError('TOO_MANY_OPERATIONS', `A batch may contain at most ${limits.maxOperationsPerBatch} operations.`)
  }
  const project = clone(input)
  const results: OperationResult[] = []
  const changed = new Set<string>()

  rawOperations.forEach((raw, index) => {
    try {
      const op = parseOrThrow(Operation, raw, `operation #${index}`)
      results.push({ index, op: op.op, ...applyOne(project, op, changed, limits) })
    } catch (error) {
      if (error instanceof DesignError) {
        throw new DesignError(error.code, `Operation #${index} (${String((raw as { op?: unknown })?.op)}) failed: ${error.message} No changes were saved.`, { failedIndex: index, ...(error.details ? { details: error.details } : {}) })
      }
      throw error
    }
  })

  normalizeProject(project)
  project.updatedAt = now()
  project.revision += 1
  const validated = parseOrThrow(Project, project, 'project after operations')
  assertConsistent(validated, limits)
  return { project: validated, results, changedPages: [...changed] }
}

function applyOne(project: ProjectT, op: Operation, changed: Set<string>, limits: Limits): Omit<OperationResult, 'index' | 'op'> {
  const lookup = assetLookup(project)
  switch (op.op) {
    case 'add_page': {
      checkCanvas(op.page.width, op.page.height, limits)
      const id = op.page.id ?? newId('pg')
      if (project.pages.some((page) => page.id === id)) throw new DesignError('DUPLICATE_ID', `Page id ${id} already exists.`)
      const page = parseOrThrow(Page, {
        id,
        name: op.page.name ?? `Page ${project.pages.length + 1}`,
        width: op.page.width,
        height: op.page.height,
        background: op.page.background ?? { type: 'solid', color: '#ffffff' },
        layers: [],
        ...(op.page.preview ? { preview: op.page.preview } : {}),
      }, 'page')
      project.pages.splice(op.index ?? project.pages.length, 0, page)
      changed.add(id)
      return { summary: `Added page ${id} (${page.width}×${page.height}).`, ids: { pageId: id } }
    }
    case 'duplicate_page': {
      const source = getPage(project, op.pageId)
      const id = op.newPageId ?? newId('pg')
      if (project.pages.some((page) => page.id === id)) throw new DesignError('DUPLICATE_ID', `Page id ${id} already exists.`)
      const copy = clone(source)
      copy.id = id
      copy.name = op.name ?? `${source.name} copy`
      if (op.preview === null) delete copy.preview
      else if (op.preview) copy.preview = parseOrThrow(PagePreview, op.preview, 'preview')
      // Layer ids are unique per page, so they can be kept; this lets series pages share structure.
      project.pages.splice(project.pages.indexOf(source) + 1, 0, copy)
      changed.add(id)
      return { summary: `Duplicated ${op.pageId} as ${id}.`, ids: { pageId: id } }
    }
    case 'update_page': {
      const page = getPage(project, op.pageId)
      if (op.name !== undefined) page.name = op.name
      if (op.width !== undefined || op.height !== undefined) {
        const width = op.width ?? page.width
        const height = op.height ?? page.height
        checkCanvas(width, height, limits)
        page.width = width
        page.height = height
      }
      if (op.background) page.background = parseOrThrow(Background, op.background, 'background')
      if (op.preview === null) delete page.preview
      else if (op.preview) page.preview = parseOrThrow(PagePreview, op.preview, 'preview')
      changed.add(page.id)
      return { summary: `Updated page ${page.id}.` }
    }
    case 'remove_page': {
      const page = getPage(project, op.pageId)
      project.pages.splice(project.pages.indexOf(page), 1)
      changed.add(page.id)
      return { summary: `Removed page ${page.id}.` }
    }
    case 'move_page': {
      const page = getPage(project, op.pageId)
      project.pages.splice(project.pages.indexOf(page), 1)
      project.pages.splice(Math.min(op.index, project.pages.length), 0, page)
      return { summary: `Moved page ${page.id} to index ${op.index}.` }
    }
    case 'set_background': {
      const page = getPage(project, op.pageId)
      page.background = parseOrThrow(Background, op.background, 'background')
      changed.add(page.id)
      return { summary: `Set background of ${page.id} (${page.background.type}).` }
    }
    case 'add_layer': {
      const page = getPage(project, op.pageId)
      const taken = collectLayerIds(page.layers)
      const rawLayer = withIds(op.layer, new Set(taken))
      const layer = parseOrThrow(Layer, rawLayer, 'layer')
      const ids = collectLayerIds([layer])
      for (const id of ids) {
        if (taken.has(id)) throw new DesignError('DUPLICATE_ID', `Layer id ${id} already exists on page ${page.id}.`)
      }
      let siblings = page.layers
      if (op.parentId) {
        const parent = locate(page.layers, op.parentId)
        if (!parent || parent.layer.type !== 'group') throw new DesignError('LAYER_NOT_FOUND', `Group ${op.parentId} does not exist on page ${page.id}.`)
        siblings = parent.layer.children
      }
      siblings.splice(Math.min(op.index ?? siblings.length, siblings.length), 0, layer)
      changed.add(page.id)
      return { summary: `Added ${layer.type} layer ${layer.id} to ${page.id}.`, ids: { layerId: layer.id } }
    }
    case 'update_layer': {
      const page = getPage(project, op.pageId)
      const found = locate(page.layers, op.layerId)
      if (!found) throw new DesignError('LAYER_NOT_FOUND', `Layer ${op.layerId} does not exist on page ${page.id}.`)
      if ('id' in op.patch || 'type' in op.patch) throw new DesignError('INVALID_INPUT', 'patch cannot change id or type; remove and re-add the layer instead.')
      if ('children' in op.patch) throw new DesignError('INVALID_INPUT', 'patch cannot replace group children; use add_layer/remove_layer/group_layers.')
      const patch = proportionalPatch(found.layer, op.patch, lookup)
      const merged = deepMerge(found.layer as unknown as Record<string, unknown>, patch)
      found.list[found.index] = parseOrThrow(Layer, merged, `layer ${op.layerId}`)
      changed.add(page.id)
      return { summary: `Updated layer ${op.layerId} (${Object.keys(op.patch).join(', ')}).` }
    }
    case 'remove_layer': {
      const page = getPage(project, op.pageId)
      const found = locate(page.layers, op.layerId)
      if (!found) throw new DesignError('LAYER_NOT_FOUND', `Layer ${op.layerId} does not exist on page ${page.id}.`)
      found.list.splice(found.index, 1)
      changed.add(page.id)
      return { summary: `Removed layer ${op.layerId}.` }
    }
    case 'reorder_layer': {
      const page = getPage(project, op.pageId)
      const found = locate(page.layers, op.layerId)
      if (!found) throw new DesignError('LAYER_NOT_FOUND', `Layer ${op.layerId} does not exist on page ${page.id}.`)
      const { list, index, layer } = found
      list.splice(index, 1)
      const target = op.position === 'front' ? list.length
        : op.position === 'back' ? 0
          : op.position === 'forward' ? Math.min(index + 1, list.length)
            : op.position === 'backward' ? Math.max(index - 1, 0)
              : Math.min(op.position, list.length)
      list.splice(target, 0, layer)
      changed.add(page.id)
      return { summary: `Moved layer ${layer.id} to position ${target} of ${list.length}.` }
    }
    case 'group_layers': {
      const page = getPage(project, op.pageId)
      const located = op.layerIds.map((id) => {
        const found = locate(page.layers, id)
        if (!found) throw new DesignError('LAYER_NOT_FOUND', `Layer ${id} does not exist on page ${page.id}.`)
        return found
      })
      const list = located[0]!.list
      if (located.some((found) => found.list !== list)) throw new DesignError('INVALID_INPUT', 'group_layers needs layers that share the same parent.')
      const flats = flattenLayers({ ...page, layers: located.map((found) => found.layer) }, lookup)
        .filter((flat) => flat.depth === 0)
      const minX = Math.min(...flats.map((flat) => flat.bounds.x))
      const minY = Math.min(...flats.map((flat) => flat.bounds.y))
      const maxX = Math.max(...flats.map((flat) => flat.bounds.x + flat.bounds.width))
      const maxY = Math.max(...flats.map((flat) => flat.bounds.y + flat.bounds.height))
      const ordered = [...located].sort((a, b) => a.index - b.index)
      const insertAt = ordered[0]!.index
      const children = ordered.map((found) => ({ ...found.layer, x: found.layer.x - minX, y: found.layer.y - minY }) as LayerT)
      for (const found of [...ordered].reverse()) list.splice(found.index, 1)
      const groupId = op.groupId ?? newId('grp')
      if (collectLayerIds(page.layers).has(groupId)) throw new DesignError('DUPLICATE_ID', `Layer id ${groupId} already exists.`)
      const group = parseOrThrow(Layer, {
        id: groupId,
        type: 'group',
        ...(op.name ? { name: op.name } : {}),
        x: minX,
        y: minY,
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
        children,
      }, 'group')
      list.splice(insertAt, 0, group)
      changed.add(page.id)
      return { summary: `Grouped ${op.layerIds.length} layers into ${groupId}.`, ids: { groupId } }
    }
    case 'ungroup': {
      const page = getPage(project, op.pageId)
      const found = locate(page.layers, op.groupId)
      if (!found || found.layer.type !== 'group') throw new DesignError('LAYER_NOT_FOUND', `Group ${op.groupId} does not exist on page ${page.id}.`)
      const group = found.layer
      if (group.rotation !== 0) {
        throw new DesignError('INVALID_INPUT', `Group ${group.id} is rotated; set its rotation to 0 before ungrouping so children keep their placement.`)
      }
      const children = group.children.map((child) => ({ ...child, x: child.x + group.x, y: child.y + group.y, opacity: child.opacity * group.opacity }) as LayerT)
      found.list.splice(found.index, 1, ...children)
      changed.add(page.id)
      return { summary: `Ungrouped ${group.id} (${children.length} layers).` }
    }
    case 'replace_asset': {
      const from = lookup(op.fromAssetId)
      const to = lookup(op.toAssetId)
      if (!from) throw new DesignError('ASSET_NOT_FOUND', `Asset ${op.fromAssetId} does not exist.`)
      if (!to) throw new DesignError('ASSET_NOT_FOUND', `Asset ${op.toAssetId} does not exist. Import it with import_assets first.`)
      let count = 0
      for (const page of project.pages) {
        if (op.pageIds && !op.pageIds.includes(page.id)) continue
        walkLayers(page.layers, (layer) => {
          if ((layer.type === 'image' || layer.type === 'device') && layer.assetId === from.id) {
            layer.assetId = to.id
            count += 1
            changed.add(page.id)
          }
        })
        if (page.background.type === 'image' && page.background.assetId === from.id) {
          page.background.assetId = to.id
          count += 1
          changed.add(page.id)
        }
      }
      const fromRecord = project.assets.find((asset) => asset.id === from.id)!
      if (!op.pageIds) fromRecord.replacedBy = to.id
      project.audit.push({ at: now(), action: 'replace_asset', detail: `${from.id} → ${to.id} in ${count} reference(s).` })
      return { summary: `Replaced asset ${from.id} with ${to.id} in ${count} reference(s).` }
    }
    case 'set_brand': {
      project.brand = op.brand === null ? null : parseOrThrow(Brand, op.brand, 'brand')
      for (const page of project.pages) changed.add(page.id)
      return { summary: op.brand === null ? 'Cleared brand configuration.' : 'Set project brand configuration.' }
    }
    case 'set_visual_system': {
      if (op.visualSystem === undefined && op.patch === undefined) {
        throw new DesignError('INVALID_INPUT', 'set_visual_system needs "visualSystem" (object or null) or "patch".')
      }
      if (op.visualSystem !== undefined && op.patch !== undefined) {
        throw new DesignError('INVALID_INPUT', 'set_visual_system takes either "visualSystem" or "patch", not both.')
      }
      if (op.visualSystem === null) {
        project.visualSystem = null
        project.audit.push({ at: now(), action: 'set_visual_system', detail: 'cleared' })
        return { summary: 'Cleared the project visual system.' }
      }
      let raw: Record<string, unknown>
      if (op.patch) {
        if (!project.visualSystem) throw new DesignError('INVALID_INPUT', 'The project has no visual system to patch; send "visualSystem" first.')
        raw = deepMerge(project.visualSystem as unknown as Record<string, unknown>, op.patch)
      } else {
        raw = op.visualSystem!
      }
      const system = parseOrThrow(VisualSystem, { ...raw, updatedAt: now() }, 'visualSystem')
      project.visualSystem = system
      const label = `${system.direction}${system.styles.length > 0 ? ` (${system.styles.join('+')})` : ''}, ${system.status}`
      project.audit.push({ at: now(), action: 'set_visual_system', detail: `${system.name ? `${system.name}: ` : ''}${label}${system.confirmation ? `; ${system.confirmation.slice(0, 300)}` : ''}` })
      return { summary: `Saved visual system ${label}.` }
    }
    case 'set_asset_protection': {
      const asset = project.assets.find((candidate) => candidate.id === op.assetId)
      if (!asset) throw new DesignError('ASSET_NOT_FOUND', `Asset ${op.assetId} does not exist.`)
      const notes: string[] = []
      if (op.enabled !== undefined && op.enabled !== asset.protection.enabled) {
        if (!op.enabled && !op.authorization) {
          throw new DesignError('AUTHORIZATION_REQUIRED', 'Disabling protection requires "authorization": the user\'s explicit instruction.')
        }
        asset.protection.enabled = op.enabled
        notes.push(`protection ${op.enabled ? 'enabled' : 'disabled'}${op.authorization ? ` (${op.authorization})` : ''}`)
      }
      if (op.grant) {
        asset.protection.grants[op.grant.effect] = { authorization: op.grant.authorization, grantedAt: now() }
        notes.push(`granted ${op.grant.effect}: ${op.grant.authorization}`)
      }
      if (op.revoke) {
        delete asset.protection.grants[op.revoke]
        notes.push(`revoked ${op.revoke}`)
      }
      project.audit.push({ at: now(), action: 'set_asset_protection', detail: `${asset.id}: ${notes.join('; ') || 'no change'}` })
      for (const page of project.pages) changed.add(page.id)
      return { summary: `Asset ${asset.id}: ${notes.join('; ') || 'no change'}.` }
    }
    case 'rename_project': {
      project.name = op.name
      return { summary: `Renamed project to "${op.name}".` }
    }
    case 'set_screen_display': {
      const choice = op.mode === null ? undefined : { mode: op.mode, source: op.source, ...(op.reason ? { reason: op.reason } : {}), decidedAt: now() }
      let target: string
      if (op.scope === 'project') {
        if (choice) {
          project.visualSystem ??= parseOrThrow(VisualSystem, { direction: 'auto', status: 'proposed' }, 'visualSystem')
          project.visualSystem.screenDisplayPreference = choice
        } else if (project.visualSystem) {
          delete project.visualSystem.screenDisplayPreference
        }
        for (const page of project.pages) changed.add(page.id)
        target = 'project'
      } else {
        if (!op.pageId) throw new DesignError('INVALID_INPUT', `set_screen_display scope "${op.scope}" needs pageId.`)
        const page = getPage(project, op.pageId)
        if (op.scope === 'page') {
          if (choice) page.screenDisplay = choice
          else delete page.screenDisplay
          target = `page ${page.id}`
        } else {
          if (!op.layerId) throw new DesignError('INVALID_INPUT', 'set_screen_display scope "layer" needs layerId.')
          const found = locate(page.layers, op.layerId)
          if (!found || found.layer.type !== 'device') throw new DesignError('LAYER_NOT_FOUND', `Device layer ${op.layerId} does not exist on page ${page.id}.`)
          const options = found.layer.frameOptions
          if (choice) {
            options.screenDisplay = choice.mode
            options.screenDisplaySource = choice.source
            if (choice.reason) options.screenDisplayReason = choice.reason
            else delete options.screenDisplayReason
          } else {
            delete options.screenDisplay
            delete options.screenDisplaySource
            delete options.screenDisplayReason
            options.screenCorners = 'auto'
          }
          target = `layer ${found.layer.id}`
        }
        changed.add(page.id)
      }
      const label = choice ? `${choice.mode} (${choice.source})` : 'cleared (inherits)'
      project.audit.push({ at: now(), action: 'set_screen_display', detail: `${target}: ${label}${op.reason ? `; ${op.reason.slice(0, 200)}` : ''}` })
      const note = choice?.mode === 'rounded' ? ' No permission was recorded: protected screenshots without a cornerRadius grant keep corners limited to 3%.' : ''
      return { summary: `Screen display for ${target}: ${label}.${note}` }
    }
  }
}

/** Cross-reference and policy checks over the whole project. */
export function assertConsistent(project: ProjectT, limits: Limits): void {
  const problems: string[] = []
  const violations: PolicyViolation[] = []
  const lookup = assetLookup(project)
  const pageIds = new Set<string>()
  const assetIds = new Set<string>()
  for (const asset of project.assets) {
    if (assetIds.has(asset.id)) problems.push(`Duplicate asset id ${asset.id}.`)
    assetIds.add(asset.id)
  }
  for (const id of project.visualSystem?.reference?.assetIds ?? []) {
    if (!assetIds.has(id)) problems.push(`Visual system reference ${id} is not an imported asset.`)
  }
  for (const page of project.pages) {
    if (pageIds.has(page.id)) problems.push(`Duplicate page id ${page.id}.`)
    pageIds.add(page.id)
    if (page.width > limits.maxCanvasSide || page.height > limits.maxCanvasSide || page.width * page.height > limits.maxCanvasPixels) {
      problems.push(`Page ${page.id} canvas ${page.width}×${page.height} exceeds limits.`)
    }
    const seen = new Set<string>()
    let count = 0
    walkLayers(page.layers, (layer) => {
      count += 1
      if (seen.has(layer.id)) problems.push(`Duplicate layer id ${layer.id} on page ${page.id}.`)
      seen.add(layer.id)
      const assetId = layerAssetId(layer)
      if (assetId && !assetIds.has(assetId)) problems.push(`Layer ${layer.id} references missing asset ${assetId}.`)
      if (assetId && lookup(assetId)?.purpose === 'font') problems.push(`Layer ${layer.id} uses font asset ${assetId} as an image.`)
    })
    if (count > limits.maxLayersPerPage) problems.push(`Page ${page.id} has ${count} layers (limit ${limits.maxLayersPerPage}).`)
    if (page.background.type === 'image' && !assetIds.has(page.background.assetId)) {
      problems.push(`Background of ${page.id} references missing asset ${page.background.assetId}.`)
    }
    for (const flat of flattenLayers(page, lookup)) violations.push(...checkLayerPolicy(flat, lookup))
  }
  if (problems.length > 0) {
    throw new DesignError('INCONSISTENT_PROJECT', problems.slice(0, 10).join(' '), problems)
  }
  if (violations.length > 0) {
    throw new DesignError('PROTECTION_VIOLATION', violations.map((violation) => violation.message).join(' '), violations)
  }
}

export type { Asset }
