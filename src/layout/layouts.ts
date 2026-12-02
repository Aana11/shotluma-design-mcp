/**
 * Layout engine: computes starting compositions (never templates the AI is
 * locked into). Output is ordinary operations for apply_operations, so a layout
 * can be applied as-is, edited, or ignored in favour of free composition.
 *
 * Every generated placement keeps protected screenshots fully on the canvas,
 * upright (unless rotation is granted) and free of overlap (unless occlusion is
 * granted), so a generated layout always passes the protection checks.
 */
import { deviceGeometry, deviceWidthForHeight, type Rect, type ScreenDisplay } from '../engine/geometry.js'
import type { Brand, DeviceLayer, Fill, VisualSystem } from '../engine/schema.js'

export const LAYOUT_STYLES = {
  centered: {
    summary: 'Headline block above (or below) one or more upright devices centred on the canvas.',
    goodFor: 'Single hero screen, minimal sets, portrait canvases.',
  },
  side: {
    summary: 'Copy in one column, devices in the other. Columns swap between variants.',
    goodFor: 'Landscape canvases, feature explanations, desktop/tablet screenshots.',
  },
  split: {
    summary: 'Canvas split into a device zone anchored to one edge and a copy zone on the opposite edge.',
    goodFor: 'Tall canvases where a big device should dominate; alternating rhythm across a series.',
  },
  duo: {
    summary: 'Two devices side by side at staggered heights, never overlapping.',
    goodFor: 'Before/after, two related screens, comparison.',
  },
  multi: {
    summary: 'Three or more devices in a podium row: the centre one larger and higher.',
    goodFor: 'Feature overviews, product families, closing slide of a series.',
  },
  grid: {
    summary: 'Devices on an even grid under a headline.',
    goodFor: 'Many screens, galleries, landscape overview banners.',
  },
  stagger: {
    summary: 'Devices cascading diagonally. Overlap only when the occlusion grant exists; otherwise stepped without overlap.',
    goodFor: 'Depth and motion, flows that read left-to-right.',
  },
  tilted: {
    summary: 'Devices rotated a few degrees in alternating directions. Requires the user\'s rotation grant on the screenshots.',
    goodFor: 'Energetic hero slides, social posts.',
  },
} as const

export type LayoutStyle = keyof typeof LAYOUT_STYLES

export const LAYOUT_LABELS: Record<LayoutStyle, { name: string; nameZh: string; summaryZh: string; goodForZh: string }> = {
  centered: { name: 'Centered', nameZh: '居中', summaryZh: '标题与设备沿画布中央排列。', goodForZh: '竖屏、极简主视觉' },
  side: { name: 'Side by side', nameZh: '左右并列', summaryZh: '文案与设备分别放在左右两栏。', goodForZh: '横幅、功能介绍、桌面端界面' },
  split: { name: 'Split zones', nameZh: '分区', summaryZh: '让设备靠一侧，文案占据相对区域。', goodForZh: '高竖画布、系列节奏变化' },
  duo: { name: 'Two screens', nameZh: '双屏', summaryZh: '两台设备并排，高度错开并留出间隔。', goodForZh: '前后对比、两个相关页面' },
  multi: { name: 'Screen lineup', nameZh: '多屏阵列', summaryZh: '多台设备成排，居中的设备更大。', goodForZh: '功能总览、产品组合' },
  grid: { name: 'Grid', nameZh: '网格', summaryZh: '多张截图按规则网格排列。', goodForZh: '界面合集、横版概览' },
  stagger: { name: 'Staggered', nameZh: '错落', summaryZh: '让设备沿对角线依次错落。', goodForZh: '流程展示、强调动势' },
  tilted: { name: 'Tilted', nameZh: '倾斜', summaryZh: '让设备以不同角度摆放，受保护截图需先获得旋转授权。', goodForZh: '动感主视觉、社交宣传' },
}

export type LayoutItem = { assetId: string; aspect: number }

export type LayoutRequest = {
  width: number
  height: number
  items: LayoutItem[]
  logo?: LayoutItem
  style: LayoutStyle | 'auto'
  variants: number
  margin?: number
  textArea?: 'auto' | 'top' | 'bottom' | 'left' | 'right' | 'none'
  text?: { headline?: string; subheadline?: string }
  frame?: DeviceLayer['frame'] | 'auto'
  frameColor?: string
  /** Screen presentation for generated devices (default: visualSystem.device.screenDisplay, else preserve). */
  screenDisplay?: ScreenDisplay
  brand?: Brand | null
  /** Saved project visual system: supplies colors, fonts and device treatment (never positions). */
  visualSystem?: VisualSystem | null
  grants?: { rotation?: boolean; occlusion?: boolean }
}

export type LayoutVariant = {
  variant: number
  style: LayoutStyle
  description: string
  notes: string[]
  requiredGrants: string[]
  regions: { text?: Rect; devices: Rect }
  operations: Record<string, unknown>[]
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const r = (value: number) => Math.round(value * 10) / 10

function pickFrame(aspect: number, requested: LayoutRequest['frame']): DeviceLayer['frame'] {
  if (requested && requested !== 'auto') return requested
  if (aspect < 0.62) return 'phone'
  if (aspect <= 1.05) return 'tablet'
  return 'browser'
}

export function autoStyle(request: Pick<LayoutRequest, 'width' | 'height' | 'items'>): LayoutStyle {
  const landscape = request.width > request.height * 1.1
  const count = request.items.length
  if (count <= 1) return landscape ? 'side' : 'centered'
  if (count === 2) return landscape ? 'side' : 'duo'
  if (count <= 4) return 'multi'
  return 'grid'
}

type Placed = { assetId: string; frame: DeviceLayer['frame']; x: number; y: number; width: number; height: number; rotation: number }

type FrameOpts = Partial<DeviceLayer['frameOptions']>

/** Largest device (of this frame/aspect) whose rotated bounding box fits `region`; centred in it. */
function fitDevice(item: LayoutItem, frame: DeviceLayer['frame'], region: Rect, rotation = 0, align: 'center' | 'top' | 'bottom' = 'center', options: FrameOpts = {}): Placed {
  const unit = deviceGeometry(frame, 1000, item.aspect, options)
  const ratio = unit.height / 1000
  const rad = (Math.abs(rotation) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  // bbox(w) = (w cos + h sin, w sin + h cos) with h = ratio·w
  const byWidth = region.width / (cos + ratio * sin)
  const byHeight = region.height / (sin + ratio * cos)
  const width = Math.max(1, Math.min(byWidth, byHeight))
  const height = width * ratio
  const bboxH = width * sin + height * cos
  const x = region.x + (region.width - width) / 2
  const centerY = align === 'top' ? region.y + bboxH / 2 : align === 'bottom' ? region.y + region.height - bboxH / 2 : region.y + region.height / 2
  return { assetId: item.assetId, frame, x, y: centerY - height / 2, width, height, rotation }
}

/** Splits a region into n columns with a gap and fits one device in each. */
function row(items: LayoutItem[], frameOf: (item: LayoutItem) => DeviceLayer['frame'], region: Rect, gap: number, opts: { rotation?: (i: number) => number; offsetY?: (i: number) => number; weights?: number[]; frameOptions?: FrameOpts } = {}): Placed[] {
  const weights = opts.weights ?? items.map(() => 1)
  const total = weights.reduce((a, b) => a + b, 0)
  const free = region.width - gap * (items.length - 1)
  let x = region.x
  return items.map((item, index) => {
    const width = (free * weights[index]!) / total
    const offset = opts.offsetY?.(index) ?? 0
    const cell = { x, y: region.y + Math.max(0, offset), width, height: region.height - Math.abs(offset) }
    x += width + gap
    return fitDevice(item, frameOf(item), cell, opts.rotation?.(index) ?? 0, 'center', opts.frameOptions)
  })
}

/** Vertically centres a group of placements inside a region (keeps relative offsets). */
function centerGroup(placed: Placed[], region: Rect, axis: 'x' | 'y' | 'both' = 'both'): Placed[] {
  if (placed.length === 0) return placed
  const minX = Math.min(...placed.map((p) => p.x))
  const maxX = Math.max(...placed.map((p) => p.x + p.width))
  const minY = Math.min(...placed.map((p) => p.y))
  const maxY = Math.max(...placed.map((p) => p.y + p.height))
  const dx = axis === 'y' ? 0 : region.x + (region.width - (maxX - minX)) / 2 - minX
  const dy = axis === 'x' ? 0 : region.y + (region.height - (maxY - minY)) / 2 - minY
  return placed.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }))
}

function textSizes(width: number, height: number, columnWidth: number) {
  const base = Math.min(width, height * 0.8)
  const headline = Math.round(clamp(Math.min(base * 0.075, columnWidth * 0.11), 18, 420))
  const sub = Math.round(clamp(headline * 0.44, 12, 160))
  return { headline, sub, blockHeight: headline * 1.12 * 2 + headline * 0.45 + sub * 1.35 * 2 }
}

export function generateLayouts(request: LayoutRequest): LayoutVariant[] {
  const { width: W, height: H } = request
  const items = request.items
  const landscape = W > H * 1.1
  const style: LayoutStyle = request.style === 'auto' ? autoStyle(request) : request.style
  const vs = request.visualSystem ?? null
  const margin = request.margin ?? Math.round(Math.min(W, H) * (vs?.layout?.marginRatio ?? 0.06))
  const gap = Math.round(Math.min(W, H) * 0.04)
  const requestedFrame = request.frame && request.frame !== 'auto' ? request.frame : vs?.device?.frame ?? request.frame
  const frameOf = (item: LayoutItem) => pickFrame(item.aspect, requestedFrame)
  const brandColors = request.brand?.colors ?? {}
  const palette = vs?.palette ?? {}
  const textColor = palette['text'] ?? brandColors['text'] ?? '#111111'
  const mutedColor = palette['mutedText']
  const background: Fill = vs?.background?.fill ?? palette['background'] ?? brandColors['background'] ?? '#f4f4f5'
  const accent = palette['accent'] ?? brandColors['primary'] ?? brandColors['accent']
  const heading = vs?.typography?.heading
  const body = vs?.typography?.body
  const headingFont = heading?.fontFamily ?? request.brand?.fonts?.['heading'] ?? 'system-ui, sans-serif'
  const bodyFont = body?.fontFamily ?? request.brand?.fonts?.['body'] ?? headingFont
  // An explicit request is written on each device. Otherwise a saved screen-display preference
  // (project/page) is inherited at render time, so nothing is written; 0.3 behaviour without one.
  const screenDisplay = request.screenDisplay ?? (vs?.screenDisplayPreference ? undefined : vs?.device?.screenDisplay)
  const frameOptions: FrameOpts = screenDisplay ? { screenDisplay } : {}
  const frameColor = request.frameColor ?? vs?.device?.color ?? '#1c1c1e'
  const decorate = vs?.decoration?.density !== 'none'
  const rotationAllowed = Boolean(request.grants?.rotation)
  const overlapAllowed = Boolean(request.grants?.occlusion)
  const count = clamp(Math.round(request.variants), 1, 6)
  const variants: LayoutVariant[] = []

  for (let v = 0; v < count; v += 1) {
    const notes: string[] = []
    const requiredGrants: string[] = []
    const inner: Rect = { x: margin, y: margin, width: W - 2 * margin, height: H - 2 * margin }
    let textArea = request.textArea ?? 'auto'
    if (textArea === 'auto') {
      if (style === 'side') textArea = v % 2 === 0 ? 'left' : 'right'
      else if (style === 'split') textArea = v % 2 === 0 ? 'bottom' : 'top'
      else textArea = landscape && style !== 'grid' && style !== 'multi' && style !== 'stagger' ? 'left' : v % 3 === 2 ? 'bottom' : 'top'
    }
    const vertical = textArea === 'top' || textArea === 'bottom'
    const columnWidth = vertical ? inner.width : inner.width * 0.42
    const sizes = textSizes(W, H, columnWidth)
    const logoHeight = request.logo ? Math.round(sizes.headline * 1.1) : 0
    const textBlock = textArea === 'none' ? 0 : sizes.blockHeight + (request.logo ? logoHeight + sizes.headline * 0.5 : 0)
    let textRegion: Rect | undefined
    let deviceRegion: Rect
    if (textArea === 'none') {
      deviceRegion = inner
    } else if (textArea === 'top') {
      textRegion = { x: inner.x, y: inner.y, width: inner.width, height: textBlock }
      deviceRegion = { x: inner.x, y: inner.y + textBlock + gap, width: inner.width, height: inner.height - textBlock - gap }
    } else if (textArea === 'bottom') {
      textRegion = { x: inner.x, y: inner.y + inner.height - textBlock, width: inner.width, height: textBlock }
      deviceRegion = { x: inner.x, y: inner.y, width: inner.width, height: inner.height - textBlock - gap }
    } else {
      const textWidth = inner.width * 0.42
      const textX = textArea === 'left' ? inner.x : inner.x + inner.width - textWidth
      textRegion = { x: textX, y: inner.y + (inner.height - textBlock) / 2, width: textWidth, height: textBlock }
      deviceRegion = textArea === 'left'
        ? { x: inner.x + textWidth + gap, y: inner.y, width: inner.width - textWidth - gap, height: inner.height }
        : { x: inner.x, y: inner.y, width: inner.width - textWidth - gap, height: inner.height }
    }
    const scale = v === 1 && style !== 'side' ? 0.92 : 1
    const shrunk: Rect = {
      x: deviceRegion.x + (deviceRegion.width * (1 - scale)) / 2,
      y: deviceRegion.y + (deviceRegion.height * (1 - scale)) / 2,
      width: deviceRegion.width * scale,
      height: deviceRegion.height * scale,
    }

    let placed: Placed[] = []
    const n = items.length
    switch (style) {
      case 'centered':
      case 'side':
      case 'split': {
        const align = style === 'split' ? (textArea === 'bottom' ? 'top' : 'bottom') : 'center'
        if (n <= 1) {
          placed = items.map((item) => fitDevice(item, frameOf(item), shrunk, 0, align, frameOptions))
        } else {
          placed = centerGroup(row(items, frameOf, shrunk, gap, { frameOptions }), shrunk)
        }
        break
      }
      case 'duo': {
        const pair = items.slice(0, 2)
        const offset = shrunk.height * 0.08
        placed = centerGroup(row(pair, frameOf, shrunk, gap, { frameOptions, offsetY: (i) => (i === (v % 2) ? 0 : offset) }), shrunk, 'x')
        if (n > 2) notes.push(`duo uses the first two screenshots; ${n - 2} more were left out.`)
        break
      }
      case 'multi': {
        const middle = Math.floor(n / 2)
        const weights = items.map((_, i) => (i === middle && n % 2 === 1 ? 1.25 : 1))
        const offset = shrunk.height * 0.07
        placed = centerGroup(row(items, frameOf, shrunk, gap, { frameOptions, weights, offsetY: (i) => (i === middle && n % 2 === 1 ? 0 : offset) }), shrunk, 'x')
        break
      }
      case 'grid': {
        const cols = Math.max(1, Math.round(Math.sqrt((n * shrunk.width) / Math.max(1, shrunk.height) * 0.6)) || 1)
        const columns = clamp(cols, 1, n)
        const rows = Math.ceil(n / columns)
        const cellH = (shrunk.height - gap * (rows - 1)) / rows
        placed = []
        for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
          const slice = items.slice(rowIndex * columns, rowIndex * columns + columns)
          const rowRegion = { x: shrunk.x, y: shrunk.y + rowIndex * (cellH + gap), width: shrunk.width, height: cellH }
          placed.push(...centerGroup(row(slice, frameOf, rowRegion, gap, { frameOptions }), rowRegion, 'x'))
        }
        break
      }
      case 'stagger': {
        const stepY = shrunk.height * (overlapAllowed ? 0.12 : 0.1)
        if (overlapAllowed) {
          const cellW = shrunk.width / (1 + (n - 1) * 0.55)
          placed = items.map((item, i) => fitDevice(item, frameOf(item), { x: shrunk.x + i * cellW * 0.55, y: shrunk.y + i * stepY, width: cellW, height: shrunk.height - (n - 1) * stepY }, 0, 'center', frameOptions))
          notes.push('Overlapping cascade: later devices cover earlier ones (occlusion grant present).')
        } else {
          placed = row(items, frameOf, shrunk, gap, { frameOptions, offsetY: (i) => i * (stepY / Math.max(1, n - 1)) * 2 })
          placed = centerGroup(placed, shrunk)
          if (n > 1) notes.push('Stepped without overlap because overlapping a protected screenshot needs the user\'s occlusion grant.')
        }
        break
      }
      case 'tilted': {
        requiredGrants.push('rotation')
        const angle = (i: number) => (rotationAllowed ? ((i + v) % 2 === 0 ? -6 : 6) : 0)
        placed = n <= 1
          ? items.map((item) => fitDevice(item, frameOf(item), shrunk, angle(0), 'center', frameOptions))
          : centerGroup(row(items, frameOf, shrunk, gap, { frameOptions, rotation: angle }), shrunk)
        if (!rotationAllowed) notes.push('Rotation not granted for these screenshots, so devices are upright. Record the user\'s rotation authorization with set_asset_protection to tilt them.')
        break
      }
    }

    const operations: Record<string, unknown>[] = []
    const pattern = vs?.background?.pattern
    operations.push({
      op: 'set_background',
      background: typeof background === 'string'
        ? { type: 'solid', color: background, ...(pattern ? { pattern } : {}) }
        : { type: 'gradient', gradient: background, ...(pattern ? { pattern } : {}) },
    })
    if (!request.brand && !vs) notes.push('Placeholder neutral background/text colors: choose a visual direction (list_visual_styles) and a palette that fits the product and request.')
    if (vs) notes.push(`Colors, fonts and device treatment come from the saved visualSystem${vs.name ? ` "${vs.name}"` : ''}; add its decoration (${vs.decoration?.density ?? 'as described'}) and follow its rules.`)
    if (accent && style !== 'grid' && decorate) {
      const blob = Math.min(W, H) * 0.9
      operations.push({ op: 'add_layer', layer: { type: 'shape', name: 'accent shape', shape: 'ellipse', x: r(W - blob * 0.6), y: r(-blob * 0.35), width: r(blob), height: r(blob), fill: accent, opacity: 0.12 } })
    }
    placed.forEach((p, index) => {
      operations.push({
        op: 'add_layer',
        layer: {
          type: 'device',
          name: `device ${index + 1}`,
          frame: p.frame,
          assetId: p.assetId,
          x: r(p.x),
          y: r(p.y),
          width: r(p.width),
          rotation: p.rotation,
          frameOptions: { color: frameColor, ...frameOptions, ...(vs?.device?.depth !== undefined ? { depth: vs.device.depth } : {}) },
          // Shadow blur stays below the gap so one device's shadow never falls on a neighbour's screenshot.
          shadow: { x: 0, y: r(Math.min(W, H) * 0.015), blur: r(Math.min(Math.min(W, H) * 0.05, gap * 0.8)), spread: 0, color: vs?.device?.shadow?.color ?? 'rgba(0,0,0,0.22)' },
        },
      })
    })
    if (textRegion) {
      const align = vertical ? (v % 2 === 1 && !landscape ? 'left' : 'center') : 'left'
      let y = textRegion.y
      if (request.logo) {
        const logoWidth = logoHeight * request.logo.aspect
        const logoX = align === 'center' ? textRegion.x + (textRegion.width - logoWidth) / 2 : textRegion.x
        operations.push({ op: 'add_layer', layer: { type: 'image', name: 'logo', assetId: request.logo.assetId, x: r(logoX), y: r(y), width: r(logoWidth) } })
        y += logoHeight + sizes.headline * 0.5
      }
      operations.push({
        op: 'add_layer',
        layer: {
          type: 'text',
          name: 'headline',
          text: request.text?.headline ?? 'Headline goes here',
          x: r(textRegion.x), y: r(y), width: r(textRegion.width),
          style: {
            fontFamily: headingFont, fontSize: sizes.headline, fontWeight: heading?.fontWeight ?? 800, color: textColor, align,
            lineHeight: heading?.lineHeight ?? 1.12, letterSpacing: r(sizes.headline * (heading?.letterSpacing ?? -0.015)),
            ...(heading?.textTransform ? { textTransform: heading.textTransform } : {}), ...(heading?.italic ? { italic: true } : {}),
          },
        },
      })
      y += sizes.headline * 1.12 * 2 + sizes.headline * 0.45
      operations.push({
        op: 'add_layer',
        layer: {
          type: 'text',
          name: 'subheadline',
          text: request.text?.subheadline ?? 'One supporting line that explains the benefit',
          x: r(textRegion.x), y: r(y), width: r(textRegion.width),
          style: {
            fontFamily: bodyFont, fontSize: sizes.sub, fontWeight: body?.fontWeight ?? 500, color: mutedColor ?? textColor, align,
            lineHeight: body?.lineHeight ?? 1.35, ...(body?.letterSpacing !== undefined ? { letterSpacing: r(sizes.sub * body.letterSpacing) } : {}),
          },
          opacity: mutedColor ? 1 : 0.78,
        },
      })
      if (!request.text?.headline) notes.push('Headline/subheadline are placeholders: write the copy (one idea, short words, intentional line breaks).')
    }
    notes.push('Text heights are estimates; render_preview or inspect_design returns measured boxes.')
    variants.push({
      variant: v + 1,
      style,
      description: LAYOUT_STYLES[style].summary,
      notes,
      requiredGrants,
      regions: { ...(textRegion ? { text: roundRect(textRegion) } : {}), devices: roundRect(deviceRegion) },
      operations,
    })
  }
  return variants
}

const roundRect = (rect: Rect): Rect => ({ x: r(rect.x), y: r(rect.y), width: r(rect.width), height: r(rect.height) })

export { deviceWidthForHeight }
