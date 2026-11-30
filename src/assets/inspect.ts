/**
 * Format detection and metadata for local assets. Formats are detected from
 * magic bytes, never from the file extension. SVG is parsed as text and never
 * rasterized here, so no SVG feature can trigger I/O during import.
 */
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import type { Asset } from '../engine/schema.js'
import { DesignError } from '../errors.js'

export type DetectedFormat = { mime: Asset['mime']; ext: string }

export function detectFormat(bytes: Buffer): DetectedFormat | null {
  const ascii = (start: number, length: number) => bytes.subarray(start, start + length).toString('latin1')
  if (bytes.length >= 8 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a) return { mime: 'image/png', ext: '.png' }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: '.jpg' }
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return { mime: 'image/webp', ext: '.webp' }
  if (bytes.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return { mime: 'image/gif', ext: '.gif' }
  if (bytes.length >= 4 && ascii(0, 4) === 'wOF2') return { mime: 'font/woff2', ext: '.woff2' }
  if (bytes.length >= 4 && ascii(0, 4) === 'wOFF') return { mime: 'font/woff', ext: '.woff' }
  if (bytes.length >= 4 && ascii(0, 4) === 'OTTO') return { mime: 'font/otf', ext: '.otf' }
  if (bytes.length >= 4 && (bytes.readUInt32BE(0) === 0x00010000 || ascii(0, 4) === 'true')) return { mime: 'font/ttf', ext: '.ttf' }
  const head = bytes.subarray(0, 4096).toString('utf8').replace(/^﻿/, '').trimStart()
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return { mime: 'image/svg+xml', ext: '.svg' }
  return null
}

export const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

/**
 * Rejects SVG files that could run script or reference external resources.
 * Bytes are never rewritten: a file is either accepted as-is or refused.
 * (The renderer additionally loads SVG only through <img>, where browsers
 * disable scripts and external loads, and the renderer blocks all network.)
 */
export function checkSvgSafety(text: string): string[] {
  const problems: string[] = []
  const lower = text.toLowerCase()
  if (/<script[\s>]/i.test(text)) problems.push('contains <script>')
  if (/<!entity/i.test(text)) problems.push('declares XML entities')
  if (/<foreignobject[\s>]/i.test(text)) problems.push('contains <foreignObject>')
  if (/\son[a-z]+\s*=/i.test(text)) problems.push('contains event handler attributes')
  if (/javascript:/i.test(lower)) problems.push('contains javascript: URLs')
  if (/@import/i.test(text)) problems.push('contains CSS @import')
  const refs = [...text.matchAll(/(?:href|src)\s*=\s*["']\s*([^"']*)["']/gi)].map((match) => match[1] ?? '')
  const urls = [...text.matchAll(/url\(\s*["']?\s*([^"')]*)/gi)].map((match) => match[1] ?? '')
  for (const ref of [...refs, ...urls]) {
    const value = ref.trim()
    if (value === '' || value.startsWith('#') || /^data:image\/(png|jpeg|webp|gif);base64,/i.test(value)) continue
    problems.push(`references an external resource (${value.slice(0, 60)})`)
    break
  }
  return problems
}

function svgSize(text: string): { width: number; height: number } {
  const open = /<svg\b[^>]*>/i.exec(text)?.[0] ?? ''
  const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(open)?.[1]
  const parseLength = (value: string | undefined) => {
    if (!value) return undefined
    const match = /^\s*([0-9.]+)\s*(px)?\s*$/.exec(value)
    return match ? Number(match[1]) : undefined
  }
  const viewBox = attr('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const vbWidth = viewBox && viewBox.length === 4 ? viewBox[2] : undefined
  const vbHeight = viewBox && viewBox.length === 4 ? viewBox[3] : undefined
  let width = parseLength(attr('width'))
  let height = parseLength(attr('height'))
  if (width === undefined && height === undefined && vbWidth && vbHeight) {
    width = vbWidth
    height = vbHeight
  } else if (width !== undefined && height === undefined && vbWidth && vbHeight) {
    height = (width * vbHeight) / vbWidth
  } else if (height !== undefined && width === undefined && vbWidth && vbHeight) {
    width = (height * vbWidth) / vbHeight
  }
  if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height)) {
    throw new DesignError('UNSUPPORTED_ASSET', 'SVG needs a viewBox or numeric width/height to determine its size.')
  }
  return { width: Math.round(width), height: Math.round(height) }
}

export type AssetMetadata = { mime: Asset['mime']; ext: string; width: number; height: number; sha256: string; bytes: number; edges?: Asset['edges'] }

export async function readAssetMetadata(bytes: Buffer, maxPixels: number): Promise<AssetMetadata> {
  const format = detectFormat(bytes)
  if (!format) throw new DesignError('UNSUPPORTED_ASSET', 'Unsupported file type. Supported: PNG, JPEG, WebP, GIF, SVG, TTF, OTF, WOFF, WOFF2.')
  const base = { mime: format.mime, ext: format.ext, sha256: sha256(bytes), bytes: bytes.length }
  if (format.mime.startsWith('font/')) return { ...base, width: 0, height: 0 }
  if (format.mime === 'image/svg+xml') {
    const text = bytes.toString('utf8')
    const problems = checkSvgSafety(text)
    if (problems.length > 0) throw new DesignError('UNSAFE_SVG', `SVG rejected: ${problems.join(', ')}.`)
    return { ...base, ...svgSize(text) }
  }
  const meta = await sharp(bytes, { limitInputPixels: maxPixels, animated: false }).metadata()
  if (!meta.width || !meta.height) throw new DesignError('UNSUPPORTED_ASSET', 'Could not read image dimensions.')
  // EXIF orientations 5–8 swap the displayed axes; browsers honour EXIF orientation for <img>.
  const swap = (meta.orientation ?? 1) >= 5
  const edges = await sampleEdges(bytes, maxPixels).catch(() => undefined)
  return { ...base, width: swap ? meta.height : meta.width, height: swap ? meta.width : meta.height, ...(edges ? { edges } : {}) }
}

const EDGE_SEGMENTS = 24

/**
 * Reads (never modifies) the outermost pixel row/column on each side and
 * averages them in segments. Devices paint their rounded display band with
 * these colors so the screen looks edge-to-edge while the screenshot itself is
 * drawn untouched on top. Transparent edge pixels fall back to near-black.
 */
async function sampleEdges(bytes: Buffer, maxPixels: number): Promise<Asset['edges']> {
  const { data, info } = await sharp(bytes, { limitInputPixels: maxPixels }).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const line = (count: number, at: (i: number) => number) => Array.from({ length: EDGE_SEGMENTS }, (_, segment) => {
    const from = Math.floor((segment * count) / EDGE_SEGMENTS)
    const to = Math.max(from + 1, Math.floor(((segment + 1) * count) / EDGE_SEGMENTS))
    const sum = [0, 0, 0]
    let opaque = 0
    for (let i = from; i < to; i += 1) {
      const offset = at(i) * 4
      if (data[offset + 3]! < 255) continue
      opaque += 1
      for (let c = 0; c < 3; c += 1) sum[c]! += data[offset + c]!
    }
    if (opaque === 0) return '#0b0b0c'
    return `#${sum.map((value) => Math.round(value / opaque).toString(16).padStart(2, '0')).join('')}`
  })
  const w = info.width
  const h = info.height
  return {
    top: line(w, (x) => x),
    bottom: line(w, (x) => (h - 1) * w + x),
    left: line(h, (y) => y * w),
    right: line(h, (y) => y * w + w - 1),
  }
}
