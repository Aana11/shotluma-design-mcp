/**
 * Content protection for screenshots, logos and other protected assets.
 *
 * Protection is enforced on the data model (every committed batch is checked
 * here) and at the renderer entry (bytes are hash-verified when served, the
 * screen corner radius is capped, and `fill` stretching is impossible).
 * It does not rely on prompt wording.
 */
import { DEFAULT_CORNER_RATIO, deviceGeometryFor, type AssetLookup, type FlatLayer } from './geometry.js'
import type { Asset, GrantableEffect, Layer } from './schema.js'

export type PolicyViolation = {
  code: string
  layerId: string
  assetId: string
  message: string
  /** Effect that the user could explicitly authorize to lift this violation. */
  grant?: GrantableEffect
}

export { DEFAULT_CORNER_RATIO }

export const hasGrant = (asset: Asset, effect: GrantableEffect) => Boolean(asset.protection.grants[effect])

export const isProtected = (asset: Asset | undefined): asset is Asset => Boolean(asset?.protection.enabled)

export function defaultProtection(purpose: Asset['purpose']): boolean {
  return purpose === 'screenshot' || purpose === 'logo'
}

/** Asset ids referenced by a layer (images, device screens). */
export function layerAssetId(layer: Layer): string | undefined {
  if (layer.type === 'image') return layer.assetId
  if (layer.type === 'device') return layer.assetId
  return undefined
}

const normalizedRotation = (degrees: number) => {
  const value = ((degrees % 360) + 360) % 360
  return value > 180 ? value - 360 : value
}

/** Maximum screen/image corner radius (canvas px) the policy allows for this layer. */
export function cornerRadiusCap(asset: Asset | undefined, contentSize: { width: number; height: number }): number {
  if (!isProtected(asset) || hasGrant(asset, 'cornerRadius')) return Number.POSITIVE_INFINITY
  return DEFAULT_CORNER_RATIO * Math.min(contentSize.width, contentSize.height)
}

/** Effective corner radius the renderer will actually draw for a device screen. */
export function effectiveScreenRadius(flat: FlatLayer, lookup: AssetLookup): number {
  const layer = flat.layer
  if (layer.type !== 'device') return 0
  return deviceGeometryFor(layer, lookup).contentRadius
}

/**
 * Structural checks that never depend on the surrounding composition.
 * A batch that produces any of these violations is rejected as a whole.
 */
export function checkLayerPolicy(flat: FlatLayer, lookup: AssetLookup): PolicyViolation[] {
  const layer = flat.layer
  const assetId = layerAssetId(layer)
  if (!assetId) return []
  const asset = lookup(assetId)
  if (!isProtected(asset)) return []
  const violations: PolicyViolation[] = []
  const push = (code: string, message: string, grant?: GrantableEffect) =>
    violations.push({ code, layerId: layer.id, assetId, message, ...(grant ? { grant } : {}) })

  if (layer.type === 'image') {
    if (layer.fit === 'fill') {
      push('PROTECTED_STRETCH', `Layer ${layer.id} uses fit "fill" on protected asset ${assetId}; protected assets can only scale uniformly (use "contain").`)
    }
    if ((layer.fit === 'cover' || layer.crop) && !hasGrant(asset, 'crop')) {
      push('PROTECTED_CROP', `Layer ${layer.id} crops protected asset ${assetId} (fit "cover" or crop). Use fit "contain", or record the user's explicit crop authorization with set_asset_protection.`, 'crop')
    }
  }
  if (layer.type === 'device' && asset.purpose === 'logo') {
    push('LOGO_AS_SCREEN', `Layer ${layer.id} places logo asset ${assetId} inside a device screen. Place logos with an image layer.`)
  }
  if (Math.abs(normalizedRotation(flat.rotation)) > 0.01 && !hasGrant(asset, 'rotation')) {
    push('PROTECTED_ROTATION', `Layer ${layer.id} rotates protected asset ${assetId} by ${normalizedRotation(flat.rotation).toFixed(1)}° (including parent groups). Keep it upright, or record the user's explicit rotation authorization.`, 'rotation')
  }
  if ((layer.type === 'image' || layer.type === 'device') && layer.perspective && (layer.perspective.rotateX !== 0 || layer.perspective.rotateY !== 0) && !hasGrant(asset, 'perspective')) {
    push('PROTECTED_PERSPECTIVE', `Layer ${layer.id} applies a perspective transform to protected asset ${assetId} without authorization.`, 'perspective')
  }
  if (flat.effects.length > 0) {
    push('PROTECTED_EFFECT', `Layer ${layer.id} applies ${flat.effects.join(', ')} to protected asset ${assetId} (on the layer or a parent group). Blend modes, blur and masks change its pixels; apply them to decoration only, or move the asset out of that group.`)
  }
  if (flat.opacity < 0.999) {
    push('PROTECTED_OPACITY', `Layer ${layer.id} shows protected asset ${assetId} at opacity ${flat.opacity.toFixed(2)} (including parent groups). Protected assets render fully opaque; import a non-protected copy for ghosted decoration.`)
  }
  return violations
}
