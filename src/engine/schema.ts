/**
 * The single data model of a design project.
 *
 * design.json, the operation API, the layout engine, the validator and the
 * renderer all read and write these types. Every coordinate is in canvas
 * pixels of the page it belongs to (no percentages, no device-specific units),
 * so the same model works for any canvas size.
 */
import { z } from 'zod'

/** Newest project schema this engine reads and writes. */
export const SCHEMA_VERSION = 2
/**
 * Versions accepted on load. v1 -> v2 is an identity migration: v2 only adds optional
 * fields. A project is saved as v1 unless it uses a v2 feature (see project/schema-version.ts),
 * so projects edited without new features stay readable by 0.3.x engines.
 */
export const SUPPORTED_SCHEMA_VERSIONS = [1, 2] as const

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
const RGB = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/

/** Colors are restricted to hex/rgb(a)/transparent so nothing user-provided can smuggle CSS (url(), expressions) into the renderer. */
export const Color = z
  .string()
  .refine((value) => HEX.test(value) || RGB.test(value) || value === 'transparent', {
    message: 'Color must be #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(r,g,b), rgba(r,g,b,a) or "transparent".',
  })
  .describe('Color: #rrggbb, #rrggbbaa, rgb(), rgba() or "transparent".')
export type Color = z.infer<typeof Color>

export const Id = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, 'Ids use letters, digits, "_" and "-" (max 64).')

const finite = () => z.number().finite()

export const GradientStop = z.object({
  color: Color,
  at: z.number().min(0).max(1).describe('Stop position 0..1.'),
})

export const LinearGradient = z.object({
  type: z.literal('linear'),
  angle: finite().default(180).describe('CSS angle in degrees (180 = top to bottom).'),
  stops: z.array(GradientStop).min(2).max(12),
})

export const RadialGradient = z.object({
  type: z.literal('radial'),
  cx: z.number().min(-1).max(2).default(0.5),
  cy: z.number().min(-1).max(2).default(0.5),
  stops: z.array(GradientStop).min(2).max(12),
})

export const ConicGradient = z.object({
  type: z.literal('conic'),
  angle: finite().default(0).describe('Start angle in degrees (0 = up, clockwise).'),
  cx: z.number().min(-1).max(2).default(0.5),
  cy: z.number().min(-1).max(2).default(0.5),
  stops: z.array(GradientStop).min(2).max(12),
}).describe('v2. Sweep gradient around a centre (iridescent / metallic materials).')

export const Gradient = z.discriminatedUnion('type', [LinearGradient, RadialGradient, ConicGradient])
export type Gradient = z.infer<typeof Gradient>

/** A solid color or a gradient. */
export const Fill = z.union([Color, Gradient])
export type Fill = z.infer<typeof Fill>

export const Shadow = z.object({
  x: finite().default(0),
  y: finite().default(12),
  blur: z.number().min(0).max(2000).default(40),
  spread: finite().default(0),
  color: Color.default('rgba(0,0,0,0.25)'),
})
export type Shadow = z.infer<typeof Shadow>

export const Stroke = z.object({
  width: z.number().min(0).max(500),
  color: Color,
})

export const Pattern = z.object({
  kind: z.enum(['dots', 'grid', 'diagonal', 'waves', 'grain']).describe('grain (v2): deterministic film-grain noise; color alpha sets its strength.'),
  color: Color.default('rgba(255,255,255,0.12)'),
  size: z.number().min(4).max(1000).default(48).describe('Tile size in canvas px.'),
})

// ---------------------------------------------------------------------------
// Background
// ---------------------------------------------------------------------------

export const Background = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none'), pattern: Pattern.optional() }).describe('Transparent PNG background.'),
  z.object({ type: z.literal('solid'), color: Color, pattern: Pattern.optional() }),
  z.object({ type: z.literal('gradient'), gradient: Gradient, pattern: Pattern.optional() }),
  z.object({
    type: z.literal('image'),
    assetId: Id,
    fit: z.enum(['cover', 'contain']).default('cover'),
    position: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).default({ x: 0.5, y: 0.5 }),
    color: Color.default('#000000').describe('Color behind the image (visible with contain).'),
    overlay: Fill.optional(),
    overlayOpacity: z.number().min(0).max(1).default(0),
    pattern: Pattern.optional(),
  }),
])
export type Background = z.infer<typeof Background>

// ---------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------

export const BLEND_MODES = [
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'plus-lighter',
] as const

export const AlphaStop = z.object({
  at: z.number().min(0).max(1),
  alpha: z.number().min(0).max(1),
})

/** v2. Alpha mask over the layer (fades), built from gradients only, so it loads nothing. */
export const Mask = z.discriminatedUnion('type', [
  z.object({ type: z.literal('linear'), angle: finite().default(180), stops: z.array(AlphaStop).min(2).max(8) }),
  z.object({
    type: z.literal('radial'),
    cx: z.number().min(-1).max(2).default(0.5),
    cy: z.number().min(-1).max(2).default(0.5),
    stops: z.array(AlphaStop).min(2).max(8),
  }),
])
export type Mask = z.infer<typeof Mask>

const layerBase = {
  id: Id,
  name: z.string().max(120).optional(),
  x: finite().describe('Left edge of the unrotated box, canvas px (may be negative).'),
  y: finite().describe('Top edge of the unrotated box, canvas px (may be negative).'),
  width: z.number().positive().max(100_000),
  rotation: finite().default(0).describe('Degrees, clockwise, around the box center.'),
  opacity: z.number().min(0).max(1).default(1),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  shadow: Shadow.optional(),
  shadows: z.array(Shadow).max(4).optional().describe('v2. Extra shadows painted with "shadow" (layered depth, hard offset + soft ambient).'),
  blendMode: z.enum(BLEND_MODES).optional().describe('v2. How the layer mixes with what is below it. Never allowed on protected assets or groups containing them.'),
  blur: z.number().min(0).max(1000).optional().describe('v2. Gaussian blur radius in canvas px (glows, light, depth of field). Never on protected assets.'),
  mask: Mask.optional().describe('v2. Gradient alpha mask (fade out). Never on protected assets.'),
}

export const Perspective = z.object({
  rotateX: z.number().min(-60).max(60).default(0),
  rotateY: z.number().min(-60).max(60).default(0),
  distance: z.number().min(200).max(20_000).default(2400).describe('CSS perspective distance in canvas px.'),
})

export const Crop = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().gt(0).max(1),
  height: z.number().gt(0).max(1),
}).describe('Normalized crop rectangle of the source image. Requires the "crop" grant on protected assets.')

export const ImageLayer = z.object({
  ...layerBase,
  type: z.literal('image'),
  assetId: Id,
  height: z.number().positive().max(100_000).optional().describe('Omit to derive from the asset aspect ratio.'),
  fit: z.enum(['contain', 'cover', 'fill']).default('contain').describe('contain keeps the whole image; cover crops; fill stretches (never allowed for protected assets).'),
  crop: Crop.optional(),
  cornerRadius: z.number().min(0).max(10_000).default(0),
  border: Stroke.optional(),
  perspective: Perspective.optional(),
})

export const TextHighlight = z.object({
  text: z.string().min(1).max(500).describe('Exact substring of the layer text to style (every occurrence).'),
  color: Color.optional(),
  backgroundColor: Color.optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  fontFamily: z.string().max(200).optional(),
  paddingX: z.number().min(0).max(400).optional(),
  paddingY: z.number().min(0).max(400).optional(),
  cornerRadius: z.number().min(0).max(400).optional(),
  opacity: z.number().min(0).max(1).optional(),
})

export const TextStyle = z.object({
  fontFamily: z.string().max(300).default('sans-serif').describe('CSS family list, e.g. "Inter, \\"Noto Sans SC\\", sans-serif". Must name an installed system font or an imported font asset.'),
  fontSize: z.number().min(1).max(4000).default(64).describe('Canvas px.'),
  fontWeight: z.number().int().min(100).max(1000).default(400),
  italic: z.boolean().default(false),
  color: Color.default('#111111'),
  align: z.enum(['left', 'center', 'right', 'justify']).default('left'),
  verticalAlign: z.enum(['top', 'middle', 'bottom']).default('top'),
  lineHeight: z.number().min(0.5).max(4).default(1.2).describe('Multiple of fontSize.'),
  letterSpacing: z.number().min(-200).max(500).default(0).describe('Canvas px.'),
  textTransform: z.enum(['none', 'uppercase', 'lowercase', 'capitalize']).default('none'),
  underline: z.boolean().default(false),
  stroke: Stroke.optional(),
  textShadow: Shadow.optional(),
  fill: Gradient.optional().describe('v2. Gradient fill for the glyphs (overrides color for painting; color still drives contrast checks).'),
  writingMode: z.enum(['horizontal', 'vertical']).optional().describe('v2. vertical = top-to-bottom columns, right to left (CJK editorial).'),
})
export type TextStyle = z.infer<typeof TextStyle>

export const TextBox = z.object({
  fill: Fill.optional(),
  padding: z.number().min(0).max(2000).default(0),
  cornerRadius: z.number().min(0).max(10_000).default(0),
  border: Stroke.optional(),
})

export const TextLayer = z.object({
  ...layerBase,
  type: z.literal('text'),
  text: z.string().max(5000).describe('Plain text; "\\n" forces a line break.'),
  height: z.number().positive().max(100_000).optional().describe('Omit for auto height. When set, text that does not fit is reported as overflow.'),
  style: TextStyle.default(TextStyle.parse({})),
  highlights: z.array(TextHighlight).max(30).optional(),
  box: TextBox.optional(),
})

export const SHAPES = [
  'rect', 'ellipse', 'pill', 'triangle', 'diamond', 'star', 'burst', 'spark', 'blob', 'arch', 'ring', 'line', 'arrow', 'wave',
] as const

export const ShapeLayer = z.object({
  ...layerBase,
  type: z.literal('shape'),
  shape: z.enum(SHAPES),
  height: z.number().positive().max(100_000),
  fill: Fill.default('#e5e5e5').describe('Fill for closed shapes; stroke color source for line/arrow/wave/ring when stroke is omitted.'),
  stroke: Stroke.optional(),
  cornerRadius: z.number().min(0).max(10_000).default(0).describe('rect only.'),
  backdropBlur: z.number().min(0).max(500).optional().describe('v2. Frosted-glass blur of whatever is behind the shape (rect/ellipse/pill). Never over protected assets.'),
})

/** SVG path data: commands and numbers only (no references, no markup). */
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/

export const PathStroke = z.object({
  width: z.number().min(0).max(500),
  color: Color,
  dash: z.array(z.number().min(0).max(5000)).max(8).optional().describe('Dash pattern in canvas px.'),
  cap: z.enum(['butt', 'round', 'square']).default('round'),
  join: z.enum(['miter', 'round', 'bevel']).default('round'),
})

export const PathLayer = z.object({
  ...layerBase,
  type: z.literal('path'),
  height: z.number().positive().max(100_000),
  d: z.string().min(1).max(20_000).regex(PATH_DATA, 'Path data may contain SVG path commands and numbers only.').describe('SVG path data in viewBox units.'),
  viewBox: z.object({ width: z.number().positive().max(100_000), height: z.number().positive().max(100_000) }).default({ width: 100, height: 100 })
    .describe('Coordinate box of "d"; it is stretched to the layer box.'),
  fill: Fill.optional().describe('Omit (or "transparent") for an open stroke-only path.'),
  fillRule: z.enum(['nonzero', 'evenodd']).default('nonzero'),
  stroke: PathStroke.optional(),
}).describe('v2. Free vector path: organic forms, light beams, connectors, torn edges, contour lines.')

export const DEVICE_FRAMES = ['none', 'thin', 'phone', 'tablet', 'laptop', 'browser', 'window'] as const

/**
 * User-facing screen presentation (see geometry.deviceGeometry):
 * rectangle = original rectangle, nothing cut · preserve = rounded display, whole screenshot kept (inset) ·
 * rounded = real device corners on the screenshot itself (clip; needs the cornerRadius grant beyond 3% on protected screenshots).
 */
export const SCREEN_DISPLAYS = ['rectangle', 'preserve', 'rounded'] as const
export type ScreenDisplay = (typeof SCREEN_DISPLAYS)[number]

export const DeviceFrameOptions = z.object({
  screenDisplay: z.enum(SCREEN_DISPLAYS).optional().describe('User-facing screen presentation. rectangle: original rectangular screenshot, square display, nothing cut. preserve: rounded display with the whole screenshot kept inside it (same as screenCorners "inset"). rounded: real-device display corners cut into the screenshot itself; on protected screenshots this needs the cornerRadius grant, otherwise it is capped to 3%. Overrides screenCorners when set.'),
  color: Color.default('#1c1c1e').describe('Frame body color.'),
  bezel: z.number().min(0).max(0.2).optional().describe('Bezel thickness as a fraction of the device width. Omit for the frame default.'),
  cornerRadius: z.number().min(0).max(0.5).optional().describe('Outer corner radius as a fraction of the device width.'),
  screenRadius: z.number().min(0).max(10_000).optional().describe('Display corner radius in canvas px (default: concentric with the body).'),
  screenCorners: z.enum(['auto', 'inset', 'clip']).default('auto').describe('Low-level corner knob (prefer screenDisplay). auto/inset: rounded display, screenshot placed fully inside it (no pixel cut). clip: round the screenshot itself with the frame\'s concentric radius; capped to 3% of its shorter side on protected screenshots unless the cornerRadius grant exists.'),
  buttons: z.boolean().default(true).describe('Phone/tablet side buttons (drawn outside the screen).'),
  depth: z.number().min(0).max(1).default(0).describe('0 = flat; >0 adds a program-drawn 3D edge.'),
  chromeColor: Color.optional().describe('Toolbar / title bar color for browser and window frames.'),
  addressText: z.string().max(120).optional().describe('Text in the browser address pill (plain text, never loaded).'),
  screenColor: Color.optional().describe('Display color around the screenshot. Default: the uniform edge colors of the screenshot (seamless rounded display), else near-black.'),
  screenDisplaySource: z.enum(['user', 'ai', 'art-direction']).optional().describe('v2. Who chose this layer\'s screenDisplay.'),
  screenDisplayReason: z.string().max(300).optional().describe('v2. Why (shown to the user in reports).'),
})

export const DeviceLayer = z.object({
  ...layerBase,
  type: z.literal('device'),
  frame: z.enum(DEVICE_FRAMES).default('phone'),
  assetId: Id.optional().describe('Screenshot shown on the screen. The screen area takes the screenshot\'s own aspect ratio.'),
  screenAspect: z.number().positive().max(20).optional().describe('Placeholder screen aspect (width/height) used only when no asset is set.'),
  height: z.number().positive().optional().describe('Derived from width + screenshot aspect; written by the engine.'),
  frameOptions: DeviceFrameOptions.default(DeviceFrameOptions.parse({})),
  perspective: Perspective.optional(),
})

export type ImageLayer = z.infer<typeof ImageLayer>
export type TextLayer = z.infer<typeof TextLayer>
export type ShapeLayer = z.infer<typeof ShapeLayer>
export type DeviceLayer = z.infer<typeof DeviceLayer>
export type PathLayer = z.infer<typeof PathLayer>
export type GroupLayer = z.infer<typeof layerBaseGroup> & { type: 'group'; height: number; children: Layer[] }
export type Layer = ImageLayer | TextLayer | ShapeLayer | DeviceLayer | PathLayer | GroupLayer

const layerBaseGroup = z.object({ ...layerBase })

export const GroupLayer: z.ZodType<GroupLayer> = z.lazy(() =>
  z.object({
    ...layerBase,
    type: z.literal('group'),
    height: z.number().positive().max(100_000),
    children: z.array(Layer).max(500).describe('Child coordinates are relative to the group origin (x, y).'),
  }),
) as unknown as z.ZodType<GroupLayer>

export const Layer: z.ZodType<Layer> = z.lazy(() =>
  z.union([ImageLayer, TextLayer, ShapeLayer, DeviceLayer, PathLayer, GroupLayer]),
) as unknown as z.ZodType<Layer>

// ---------------------------------------------------------------------------
// Pages, assets, brand, project
// ---------------------------------------------------------------------------

/** v2. A screen-display choice at page or project level (inherited by devices without their own choice). */
export const ScreenDisplayChoice = z.object({
  mode: z.enum(SCREEN_DISPLAYS),
  source: z.enum(['user', 'ai', 'art-direction']).default('ai').describe('user = the user picked it; ai = recommended by the assistant; art-direction = implied by a chosen art direction.'),
  reason: z.string().max(300).optional().describe('Plain-language reason shown to the user.'),
  decidedAt: z.string().optional(),
}).describe('Choosing a mode never grants anything: "rounded" still needs the per-asset cornerRadius grant to cut more than 3%.')
export type ScreenDisplayChoice = z.infer<typeof ScreenDisplayChoice>

/** Generic visual styles of the style library (list_visual_styles). Guidance, never templates. */
export const VISUAL_STYLE_IDS = ['minimal', 'premium', 'tech', 'playful', 'editorial', 'soft', 'bold'] as const
export type VisualStyleId = (typeof VISUAL_STYLE_IDS)[number]

// ---------------------------------------------------------------------------
// Art direction (v2): four independent, combinable dimensions
// ---------------------------------------------------------------------------

/** Expression: space, light, material and typographic attitude. */
export const ART_DIRECTION_IDS = [
  'cinematic-hero', 'floating-layers', 'typography-driven', 'product-sculpture', 'feature-focus',
  'creative-collage', 'future-material', 'neo-brutalism', 'continuous-story', 'organic-art',
] as const
export type ArtDirectionId = (typeof ART_DIRECTION_IDS)[number]

/** Structure: where the product, the copy and the supporting zones sit. */
export const COMPOSITION_IDS = ['hero-center', 'offset-hero', 'split-band', 'diagonal', 'layered-depth', 'type-grid', 'collage-board', 'panorama'] as const
export type CompositionId = (typeof COMPOSITION_IDS)[number]

/** How the product and its features appear. */
export const PRESENTATION_IDS = ['device-hero', 'device-pair', 'frameless-card', 'card-stack', 'feature-callout', 'screen-sequence'] as const
export type PresentationId = (typeof PRESENTATION_IDS)[number]

export const DEVICE_LAYOUT_IDS = [
  'linear-array', 'center-hero', 'staggered', 'asymmetric', 'floating-depth', 'triangular',
  'freeform', 'diagonal-flow', 'fan-spread', 'layered-stack', 'isometric', 'feature-closeup',
] as const
export type DeviceLayoutId = (typeof DEVICE_LAYOUT_IDS)[number]

const deviceLayoutRegion = Crop.refine((rect) => rect.x + rect.width <= 1 && rect.y + rect.height <= 1, 'The rectangle must fit inside the unit square.')
export const DeviceLayout = z.object({
  id: z.enum(DEVICE_LAYOUT_IDS),
  primaryAssetId: Id.optional(),
  heroWeight: z.number().min(0.75).max(2.5).optional().describe('Relative linear size of the main screen versus a supporting screen.'),
  gap: z.number().min(0).max(2000).optional().describe('Preferred clearance in canvas pixels between screen boxes.'),
  minSide: z.number().positive().max(4000).optional().describe('Preferred shortest visible screen edge in canvas pixels. Reports a shortfall when it cannot fit.'),
  frame: z.enum(DEVICE_FRAMES).optional(),
  inverted: z.boolean().optional().describe('Invert the triangle.'),
  region: deviceLayoutRegion.optional().describe('Preferred product region normalized to the safe product area.'),
  anchors: z.array(z.object({
    assetId: Id,
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    weight: z.number().min(0.5).max(2.5).optional(),
  })).max(100).optional().describe('Freeform centers in the usable product region.'),
  detailCrop: deviceLayoutRegion.optional().describe('Feature inset crop in source-image coordinates. Requires the crop grant for protected assets.'),
})
export type DeviceLayout = z.infer<typeof DeviceLayout>

export const DeviceLayoutReport = z.object({
  requested: z.enum(DEVICE_LAYOUT_IDS),
  effective: z.union([z.enum(DEVICE_LAYOUT_IDS), z.enum(['single', 'compact-gallery'])]),
  primaryAssetId: Id,
  screenCount: z.number().int().positive(),
  minScreenSide: z.number().nonnegative(),
  targetMinSide: z.number().positive(),
  gap: z.number().nonnegative(),
  effects: z.array(z.enum(['rotation', 'occlusion', 'perspective', 'crop'])),
  missingPermissions: z.array(z.enum(['rotation', 'occlusion', 'perspective', 'crop'])),
  detailInset: z.boolean(),
})
export type DeviceLayoutReport = z.infer<typeof DeviceLayoutReport>

export const ArtCombo = z.object({
  visualStyles: z.array(z.enum(VISUAL_STYLE_IDS)).max(3).default([]).describe('Look (palette/type character). Empty = taken from the saved visual system.'),
  composition: z.enum(COMPOSITION_IDS),
  artDirection: z.enum(ART_DIRECTION_IDS),
  secondaryArtDirection: z.enum(ART_DIRECTION_IDS).optional().describe('Optional second expression mixed in (its light/material/type traits, not its structure).'),
  presentation: z.enum(PRESENTATION_IDS),
  deviceLayout: DeviceLayout.optional(),
})
export type ArtCombo = z.infer<typeof ArtCombo>

export const WORKFLOW_MODES = ['explore', 'fast', 'guided'] as const
export type WorkflowMode = (typeof WORKFLOW_MODES)[number]
const DesignWorkflow = z.object({
  mode: z.enum(WORKFLOW_MODES),
  round: Id.optional(),
  previewRevision: z.number().int().nonnegative().optional(),
  decision: z.object({
    pageId: Id,
    round: Id,
    revision: z.number().int().nonnegative(),
    label: z.string(),
    combo: ArtCombo,
    source: z.enum(['user', 'studio', 'delegated']),
    note: z.string().min(1).max(600),
    promoted: z.boolean().optional(),
  }).optional(),
  validatedRevision: z.number().int().nonnegative().optional(),
  exportedRevision: z.number().int().nonnegative().optional(),
})

export const CandidateMeta = z.object({
  round: Id.describe('Candidate round: candidates generated together for one decision.'),
  combo: ArtCombo,
  deviceLayout: DeviceLayoutReport.optional(),
  rationale: z.string().max(600).optional(),
  status: z.enum(['proposed', 'selected', 'rejected']).default('proposed'),
  createdBy: z.enum(['ai', 'user', 'studio']).default('ai'),
  createdAt: z.string().optional(),
  sourcePageId: Id.optional().describe('Page whose canvas, copy and screenshots the candidate was built from.'),
  assetIds: z.array(Id).optional(),
  copy: z.object({
    headline: z.string().max(200).optional(),
    subheadline: z.string().max(300).optional(),
    eyebrow: z.string().max(40).optional(),
    features: z.array(z.string().max(60)).max(3).optional(),
  }).optional().describe('Common copy used to regenerate or mix this option.'),
  degraded: z.array(z.string().max(300)).max(10).optional().describe('What the composer toned down because a protection grant was missing.'),
})
export type CandidateMeta = z.infer<typeof CandidateMeta>

export const PagePreview = z.object({
  direction: z.string().min(1).max(60).describe('Visual direction this page previews, e.g. "minimal" or "premium+editorial".'),
  label: z.string().max(120).optional().describe('Short label shown to the user when comparing, e.g. "A · Minimal".'),
  candidate: CandidateMeta.optional().describe('v2. Set on art-direction candidates (generate_candidates / Studio).'),
}).describe('Marks a page as a low-cost visual-direction preview. Preview pages are skipped by export_design unless pageIds names them.')

export const Page = z.object({
  id: Id,
  name: z.string().min(1).max(120),
  width: z.number().int().min(16),
  height: z.number().int().min(16),
  background: Background.default({ type: 'solid', color: '#ffffff' }),
  layers: z.array(Layer).max(2000).default([]),
  preview: PagePreview.optional(),
  screenDisplay: ScreenDisplayChoice.optional().describe('v2. Page-level screen display for devices without their own choice.'),
})
export type Page = z.infer<typeof Page>

export const ASSET_PURPOSES = ['screenshot', 'logo', 'image', 'background', 'decoration', 'font'] as const
export type AssetPurpose = (typeof ASSET_PURPOSES)[number]

export const GRANTABLE_EFFECTS = ['rotation', 'perspective', 'crop', 'occlusion', 'cornerRadius'] as const
export type GrantableEffect = (typeof GRANTABLE_EFFECTS)[number]

export const Grant = z.object({
  authorization: z.string().min(3).max(500).describe('Quote or summary of the user instruction that authorizes this effect.'),
  grantedAt: z.string(),
})

export const Protection = z.object({
  enabled: z.boolean(),
  grants: z.partialRecord(z.enum(GRANTABLE_EFFECTS), Grant).default({}),
})
export type Protection = z.infer<typeof Protection>

export const Asset = z.object({
  id: Id,
  name: z.string().max(255).describe('Original file name.'),
  file: z.string().max(400).describe('Path relative to the project directory, e.g. "assets/ss_ab12.png".'),
  mime: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/gif', 'font/ttf', 'font/otf', 'font/woff', 'font/woff2']),
  width: z.number().int().min(0),
  height: z.number().int().min(0),
  aspectRatio: z.number().min(0),
  bytes: z.number().int().min(0),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  purpose: z.enum(ASSET_PURPOSES),
  protection: Protection,
  fontFamily: z.string().max(120).optional().describe('CSS family name registered for font assets.'),
  importedAt: z.string(),
  replacedBy: Id.optional(),
  edges: z.object({ top: z.array(Color).max(64), bottom: z.array(Color).max(64), left: z.array(Color).max(64), right: z.array(Color).max(64) }).optional()
    .describe('Average colors of the outermost pixel row/column, in segments, sampled (read-only) at import. Used to fill the rounded display band around a screenshot.'),
})
export type Asset = z.infer<typeof Asset>

export const Brand = z.object({
  name: z.string().max(120).optional(),
  colors: z.record(z.string().max(40), Color).optional(),
  fonts: z.record(z.string().max(40), z.string().max(300)).optional().describe('Role → CSS family list, e.g. {"heading": "Inter, sans-serif"}.'),
  style: z.object({
    keywords: z.array(z.string().max(40)).max(20).optional(),
    logoProtection: z.boolean().optional(),
    screenshotProtection: z.boolean().optional(),
  }).passthrough().optional(),
  notes: z.string().max(4000).optional(),
}).passthrough()
export type Brand = z.infer<typeof Brand>

// ---------------------------------------------------------------------------
// Visual system (the chosen design language, kept with the project)
// ---------------------------------------------------------------------------

/** How the direction was reached: a library style (or a mix), AI-decided, user-described, or extracted from a reference. */
export const VISUAL_DIRECTIONS = ['preset', 'auto', 'custom', 'reference'] as const

const TypeRole = z.object({
  fontFamily: z.string().max(300).describe('CSS family list; must name installed or imported fonts.'),
  fontWeight: z.number().int().min(100).max(1000).optional(),
  letterSpacing: z.number().min(-0.2).max(1).optional().describe('In em (multiple of fontSize), e.g. -0.02.'),
  lineHeight: z.number().min(0.5).max(4).optional(),
  textTransform: z.enum(['none', 'uppercase', 'lowercase', 'capitalize']).optional(),
  italic: z.boolean().optional(),
})

export const VisualSystem = z.object({
  direction: z.enum(VISUAL_DIRECTIONS).describe('preset = one or more library styles; auto = AI decided; custom = user-described; reference = derived from a reference.'),
  styles: z.array(z.enum(VISUAL_STYLE_IDS)).max(3).default([]).describe('Base library styles; several = a mix, the first one dominant.'),
  name: z.string().max(80).optional().describe('Short name of the system, e.g. "Quiet premium".'),
  summary: z.string().max(600).optional().describe('One or two sentences describing the look.'),
  rationale: z.string().max(1000).optional().describe('Why it fits the product, audience and purpose.'),
  status: z.enum(['proposed', 'confirmed']).default('proposed'),
  confirmation: z.string().max(500).optional().describe('The user\'s words choosing or approving it (or "user asked to generate directly").'),
  reference: z.object({
    notes: z.string().max(1000).describe('Principles taken from the reference (relationships, density, type character), not its brand assets.'),
    assetIds: z.array(Id).max(10).optional().describe('Reference images imported with purpose "image"; never placed on pages unless asked.'),
  }).optional(),
  palette: z.record(z.string().max(40), Color).default({}).describe('Role → color, e.g. background, surface, text, mutedText, accent, accent2.'),
  typography: z.object({
    heading: TypeRole.optional(),
    body: TypeRole.optional(),
    accent: TypeRole.optional(),
    headlineScale: z.number().min(0.01).max(0.3).optional().describe('Headline size as a fraction of the canvas shorter side.'),
    subheadlineRatio: z.number().min(0.1).max(1).optional().describe('Subheadline size relative to the headline.'),
  }).default({}),
  background: z.object({
    fill: Fill.optional().describe('Default page background fill (color or gradient).'),
    pattern: Pattern.optional(),
    notes: z.string().max(500).optional(),
  }).optional(),
  decoration: z.object({
    density: z.enum(['none', 'low', 'medium', 'high']).optional(),
    shapes: z.array(z.enum(SHAPES)).max(14).optional(),
    notes: z.string().max(500).optional(),
  }).optional(),
  device: z.object({
    frame: z.enum(DEVICE_FRAMES).optional(),
    color: Color.optional().describe('Frame body color.'),
    screenDisplay: z.enum(SCREEN_DISPLAYS).optional(),
    shadow: Shadow.optional(),
    depth: z.number().min(0).max(1).optional(),
  }).optional(),
  layout: z.object({
    marginRatio: z.number().min(0).max(0.3).optional().describe('Outer margin as a fraction of the canvas shorter side.'),
    textPosition: z.enum(['top', 'bottom', 'left', 'right', 'mixed']).optional(),
    layoutStyles: z.array(z.string().max(40)).max(8).optional().describe('Preferred generate_layout styles.'),
  }).optional(),
  rules: z.array(z.string().max(240)).max(20).default([]).describe('Do / don\'t rules that keep later pages consistent.'),
  art: z.object({
    composition: z.enum(COMPOSITION_IDS).optional(),
    artDirection: z.enum(ART_DIRECTION_IDS).optional(),
    secondaryArtDirection: z.enum(ART_DIRECTION_IDS).optional(),
    presentation: z.enum(PRESENTATION_IDS).optional(),
    deviceLayout: DeviceLayout.optional(),
    notes: z.string().max(600).optional(),
  }).optional().describe('v2. The agreed art-direction combination, reused by later pages of the series.'),
  screenDisplayPreference: ScreenDisplayChoice.optional().describe('v2. Project-wide screen display preference, inherited by pages and devices without their own choice. Separate from device.screenDisplay (a generator hint kept for 0.3 compatibility).'),
  updatedAt: z.string().optional(),
})
export type VisualSystem = z.infer<typeof VisualSystem>

export const AuditEntry = z.object({
  at: z.string(),
  action: z.string().max(80),
  detail: z.string().max(1000),
})

export const Project = z.object({
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  id: Id,
  name: z.string().min(1).max(120),
  createdAt: z.string(),
  updatedAt: z.string(),
  revision: z.number().int().min(0).default(0),
  brand: Brand.nullable().default(null),
  visualSystem: VisualSystem.nullable().default(null).describe('The chosen design language; later pages, edits and series reuse it.'),
  workflow: DesignWorkflow.optional(),
  assets: z.array(Asset).default([]),
  pages: z.array(Page).default([]),
  audit: z.array(AuditEntry).default([]),
})
export type Project = z.infer<typeof Project>
