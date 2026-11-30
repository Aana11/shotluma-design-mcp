/**
 * Render-level proof that protected pixels reach the output unaltered.
 *
 * For every visible protected layer we render a reference image containing only
 * that layer's protected pixels (same transforms, transparent elsewhere). Every
 * pixel that is fully opaque in the reference must be identical in the final
 * render — any difference means something drew over the asset.
 *
 * In addition, the final render is compared with the source file itself:
 *  - exact:     1:1 scale, integer position, no transform → pixels must match the decoded file.
 *  - resampled: uniform scale, integer-aligned box → PSNR against a Lanczos resample (Skia and
 *               libvips resample differently, so this is a tolerance check, never "identical").
 *  - transformed: rotation/perspective → only the occlusion check applies.
 */
import sharp from 'sharp'
import { flattenLayers, imageContentRect, sourceAspect, type AssetLookup } from '../engine/geometry.js'
import { assetLookup } from '../engine/operations.js'
import { isProtected, layerAssetId } from '../engine/protection.js'
import type { Page, Project } from '../engine/schema.js'
import type { Renderer } from '../renderer/renderer.js'
import { readVerifiedAsset } from '../renderer/renderer.js'

export type FidelityReport = {
  layerId: string
  assetId: string
  occlusion: { comparedPixels: number; mismatchedPixels: number; maxChannelDiff: number; pass: boolean }
  source:
    | { mode: 'exact'; comparedPixels: number; mismatchedPixels: number; maxChannelDiff: number; pass: boolean }
    | { mode: 'resampled'; scale: number; psnr: number; meanAbsDiff: number; pass: boolean }
    | { mode: 'transformed' | 'skipped'; reason: string; pass: true }
}

/** Channel tolerance for the occlusion comparison (identical rasterization expected; allows 1-level noise). */
const OCCLUSION_TOLERANCE = 1
const RESAMPLED_MIN_PSNR = 30

type Raw = { data: Buffer; width: number; height: number }

const toRaw = async (png: Buffer): Promise<Raw> => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

const isInteger = (value: number) => Math.abs(value - Math.round(value)) < 1e-6

export async function checkFidelity(renderer: Renderer, projectDir: string, project: Project, page: Page, finalPng: Buffer): Promise<FidelityReport[]> {
  const lookup = assetLookup(project)
  const targets = flattenLayers(page, lookup).filter((flat) => {
    const id = layerAssetId(flat.layer)
    return flat.visible && id !== undefined && isProtected(lookup(id))
  })
  if (targets.length === 0) return []
  const final = await toRaw(finalPng)
  const reports: FidelityReport[] = []
  for (const flat of targets) {
    const assetId = layerAssetId(flat.layer)!
    const reference = await renderer.renderPage({
      projectDir, project, page,
      html: { mode: 'full', isolateLayerId: flat.layer.id },
      screenshot: true, measure: false, checkFonts: false,
    })
    const ref = await toRaw(reference.png!)
    let compared = 0
    let mismatched = 0
    let maxDiff = 0
    for (let offset = 0; offset < ref.data.length; offset += 4) {
      if (ref.data[offset + 3] !== 255) continue
      compared += 1
      let diff = 0
      for (let channel = 0; channel < 3; channel += 1) {
        diff = Math.max(diff, Math.abs(ref.data[offset + channel]! - final.data[offset + channel]!))
      }
      if (diff > OCCLUSION_TOLERANCE) mismatched += 1
      if (diff > maxDiff) maxDiff = diff
    }
    reports.push({
      layerId: flat.layer.id,
      assetId,
      occlusion: { comparedPixels: compared, mismatchedPixels: mismatched, maxChannelDiff: maxDiff, pass: compared > 0 && mismatched === 0 },
      source: await compareWithSource(projectDir, lookup, flat, final, ref),
    })
  }
  return reports
}

async function compareWithSource(
  projectDir: string,
  lookup: AssetLookup,
  flat: ReturnType<typeof flattenLayers>[number],
  final: Raw,
  ref: Raw,
): Promise<FidelityReport['source']> {
  const layer = flat.layer
  if (layer.type !== 'image') return { mode: 'skipped', reason: 'Device screens are positioned on sub-pixel frame geometry; covered by the occlusion check.', pass: true }
  const asset = lookup(layer.assetId)!
  if (asset.mime === 'image/svg+xml') return { mode: 'skipped', reason: 'Vector source has no fixed pixel grid.', pass: true }
  const m = flat.matrix
  const rotated = Math.abs(m[1]) > 1e-9 || Math.abs(m[2]) > 1e-9 || m[0] < 0 || m[3] < 0
  if (rotated || (layer.perspective && (layer.perspective.rotateX !== 0 || layer.perspective.rotateY !== 0))) {
    return { mode: 'transformed', reason: 'Rotation/perspective resamples the asset; only the occlusion check applies.', pass: true }
  }
  if (layer.crop || layer.fit !== 'contain') return { mode: 'skipped', reason: 'Cropped placement.', pass: true }
  const content = imageContentRect(flat.size, sourceAspect(asset), 'contain')
  const left = m[4] + content.x
  const top = m[5] + content.y
  if (![left, top, content.width, content.height].every(isInteger)) {
    return { mode: 'skipped', reason: 'Placement is not pixel-aligned (fractional position or size).', pass: true }
  }
  const x = Math.round(left)
  const y = Math.round(top)
  const width = Math.round(content.width)
  const height = Math.round(content.height)
  if (x < 0 || y < 0 || x + width > final.width || y + height > final.height) {
    return { mode: 'skipped', reason: 'Asset extends past the canvas.', pass: true }
  }
  const bytes = await readVerifiedAsset(projectDir, asset)
  const exact = width === asset.width && height === asset.height
  const source = await sharp(bytes)
    .rotate()
    .resize(exact ? undefined : { width, height, fit: 'fill', kernel: 'lanczos3' })
    .ensureAlpha()
    .raw()
    .toBuffer()
  let compared = 0
  let mismatched = 0
  let maxDiff = 0
  let sumAbs = 0
  let sumSq = 0
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const offset = ((y + row) * final.width + (x + col)) * 4
      if (ref.data[offset + 3] !== 255) continue // clipped by corner radius or covered by nothing opaque
      const sourceOffset = (row * width + col) * 4
      if (source[sourceOffset + 3] !== 255) continue // transparent source pixels blend with the background
      compared += 1
      let diff = 0
      for (let channel = 0; channel < 3; channel += 1) {
        const d = Math.abs(source[sourceOffset + channel]! - final.data[offset + channel]!)
        diff = Math.max(diff, d)
        sumAbs += d
        sumSq += d * d
      }
      if (diff > 0) mismatched += 1
      maxDiff = Math.max(maxDiff, diff)
    }
  }
  if (exact) return { mode: 'exact', comparedPixels: compared, mismatchedPixels: mismatched, maxChannelDiff: maxDiff, pass: compared > 0 && mismatched === 0 }
  const mse = sumSq / Math.max(1, compared * 3)
  const psnr = mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse)
  return {
    mode: 'resampled',
    scale: Math.round((width / asset.width) * 10000) / 10000,
    psnr: Math.round(psnr * 100) / 100,
    meanAbsDiff: Math.round((sumAbs / Math.max(1, compared * 3)) * 1000) / 1000,
    pass: psnr >= RESAMPLED_MIN_PSNR,
  }
}
