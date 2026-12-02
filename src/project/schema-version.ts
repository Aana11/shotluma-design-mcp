/**
 * Decides which schema version a project needs on disk.
 *
 * v2 only adds optional fields, so a project that uses none of them is saved as v1 and
 * stays readable by 0.3.x engines. A project that uses any v2 feature is saved as v2, so
 * an older engine refuses it (SCHEMA_TOO_NEW) instead of silently dropping fields.
 */
import type { Fill, Layer, Page, Project } from '../engine/schema.js'

const isConic = (fill: Fill | undefined) => typeof fill === 'object' && fill !== null && fill.type === 'conic'

function layerNeedsV2(layer: Layer): boolean {
  if (layer.type === 'path') return true
  if (layer.shadows || layer.blendMode || layer.blur !== undefined || layer.mask) return true
  switch (layer.type) {
    case 'shape':
      return layer.backdropBlur !== undefined || isConic(layer.fill)
    case 'text':
      return Boolean(layer.style.fill || layer.style.writingMode || isConic(layer.box?.fill))
    case 'device':
      return Boolean(layer.frameOptions.screenDisplaySource || layer.frameOptions.screenDisplayReason)
    case 'group':
      return layer.children.some(layerNeedsV2)
    default:
      return false
  }
}

function pageNeedsV2(page: Page): boolean {
  if (page.screenDisplay || page.preview?.candidate) return true
  const bg = page.background
  if (bg.pattern?.kind === 'grain') return true
  if (bg.type === 'gradient' && isConic(bg.gradient)) return true
  if (bg.type === 'image' && isConic(bg.overlay)) return true
  return page.layers.some(layerNeedsV2)
}

export function requiredSchemaVersion(project: Project): 1 | 2 {
  if (project.workflow) return 2
  const vs = project.visualSystem
  if (vs && (vs.screenDisplayPreference || isConic(vs.background?.fill) || vs.background?.pattern?.kind === 'grain' || vs.art)) return 2
  return project.pages.some(pageNeedsV2) ? 2 : 1
}
