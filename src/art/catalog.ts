/**
 * Art direction knowledge: the Composition, Art Direction and Presentation dimensions.
 * (The Visual Style dimension is the existing library in style/visual-styles.ts.)
 *
 * Every entry is design knowledge (principles, fit, primitives, risks) AND has a matching
 * procedural implementation in art/composer.ts. Nothing here fixes a color, a font or a brand:
 * colors come from the product's screenshots or the saved visual system.
 */
import type { ArtDirectionId, CompositionId, PresentationId, VisualStyleId } from '../engine/schema.js'

export type ArtDirectionSpec = {
  id: ArtDirectionId
  name: string
  nameZh: string
  idea: string
  space: string
  light: string
  material: string
  typography: string
  goodFor: string[]
  primitives: string[]
  defaultComposition: CompositionId
  defaultPresentation: PresentationId
  pairsWith: VisualStyleId[]
  /** Expression that needs a protection grant; without it the composer uses the upright, uncovered version. */
  grantOptional?: { effect: 'rotation' | 'perspective' | 'crop' | 'occlusion' | 'cornerRadius'; adds: string }[]
  avoid: string[]
}

export const ART_DIRECTIONS: Record<ArtDirectionId, ArtDirectionSpec> = {
  'cinematic-hero': {
    id: 'cinematic-hero', name: 'Cinematic Hero', nameZh: '电影感主视觉',
    idea: 'A single product shot lit like a film still: darkness, one strong light, atmosphere.',
    space: 'Deep, quiet negative space; the product sits in a pool of light.',
    light: 'Top light beam and a rim glow in the product\'s accent hue; vignette falls to near-black.',
    material: 'Film grain over the ground; nothing glossy.',
    typography: 'Restrained: medium weight headline, tracked uppercase eyebrow in the accent, generous leading.',
    goodFor: ['launch hero', 'premium subscriptions', 'single strongest benefit', 'dark-UI products'],
    primitives: ['radial gradient vignette', 'path light beam + blur + screen blend', 'blurred glow ellipse', 'grain', 'contact shadow'],
    defaultComposition: 'hero-center', defaultPresentation: 'device-hero',
    pairsWith: ['premium', 'tech', 'minimal'],
    grantOptional: [{ effect: 'cornerRadius', adds: 'real device corners for a photographic look' }],
    avoid: ['more than one light source', 'busy copy', 'light leaking onto the screenshot (validate catches it)'],
  },
  'floating-layers': {
    id: 'floating-layers', name: 'Floating Layers', nameZh: '悬浮层次',
    idea: 'The interface floats in a calm space; translucent planes at different depths suggest a system.',
    space: 'Three depth planes: blurred far orbs, glass planes, crisp product in front.',
    light: 'Soft diffuse daylight; ambient + key shadow pairs give each plane its height.',
    material: 'Frosted glass panels (backdrop blur), soft pastel light.',
    typography: 'Clean sans, medium–semibold, calm sentence case.',
    goodFor: ['productivity and finance apps', 'feature overviews', 'multi-screen products'],
    primitives: ['backdrop-blur glass rects', 'layered shadows', 'blurred orbs (depth of field)', 'soft gradients'],
    defaultComposition: 'layered-depth', defaultPresentation: 'card-stack',
    pairsWith: ['soft', 'minimal', 'tech'],
    grantOptional: [{ effect: 'occlusion', adds: 'cards overlap like a real stack' }],
    avoid: ['glass panels in front of a screenshot', 'muddy grey glass on grey grounds'],
  },
  'typography-driven': {
    id: 'typography-driven', name: 'Typography Driven', nameZh: '文字主导',
    idea: 'The words are the image: an oversized headline builds the composition and the product answers it.',
    space: 'Strict typographic grid; large type block, product aligned to a column.',
    light: 'Flat; contrast between ink and paper does the work.',
    material: 'Paper or ink grounds; hairline rules; outline type as texture.',
    typography: 'Display-size headline (heavy or high-contrast serif), outline echo of the key word behind the product, index numbers.',
    goodFor: ['content, reading, education, journaling', 'brand statements', 'campaigns with a sharp line'],
    primitives: ['oversized text', 'outline (stroke) text', 'gradient text fill', 'vertical CJK text', 'rules'],
    defaultComposition: 'type-grid', defaultPresentation: 'device-hero',
    pairsWith: ['editorial', 'bold', 'minimal'],
    avoid: ['long headlines (≤ 4 short lines)', 'type over the screenshot'],
  },
  'product-sculpture': {
    id: 'product-sculpture', name: 'Product Sculpture', nameZh: '产品雕塑',
    idea: 'The device is presented as an object on a pedestal in a studio, like a museum piece.',
    space: 'Studio sweep: wall and floor meet at a soft horizon; the plinth anchors the product.',
    light: 'Key light from above-left, soft falloff, contact shadow on the plinth.',
    material: 'Matte plinth with gradient shading, satin backdrop.',
    typography: 'Minimal centred caption; light or medium weights.',
    goodFor: ['hardware companions', 'premium tools', 'launch announcements'],
    primitives: ['linear backdrop with horizon', 'ellipse + rect cylinder plinth', 'contact shadow blur', 'radial key light'],
    defaultComposition: 'hero-center', defaultPresentation: 'device-hero',
    pairsWith: ['premium', 'minimal', 'soft'],
    grantOptional: [{ effect: 'perspective', adds: 'a three-quarter turn of the device' }, { effect: 'cornerRadius', adds: 'real device corners' }],
    avoid: ['more than one product', 'small type far from the product'],
  },
  'feature-focus': {
    id: 'feature-focus', name: 'Feature Focus', nameZh: '功能聚焦',
    idea: 'One feature, explained: the product with numbered callouts that point at what matters.',
    space: 'Product offset to one side, callouts in the counter-space with leader lines.',
    light: 'Neutral ground with a spotlight behind the product.',
    material: 'Clean chips, dotted leader paths, numbered markers.',
    typography: 'Headline states the feature; short callout labels (2–5 words).',
    goodFor: ['store screenshots 2..n', 'feature launches', 'tutorial-like explanations'],
    primitives: ['callout chips', 'path leader lines with dash', 'radial spotlight', 'numbered markers'],
    defaultComposition: 'offset-hero', defaultPresentation: 'feature-callout',
    pairsWith: ['minimal', 'tech', 'editorial'],
    grantOptional: [{ effect: 'crop', adds: 'a magnified detail of the screenshot' }],
    avoid: ['callouts covering the screenshot', 'more than three callouts'],
  },
  'creative-collage': {
    id: 'creative-collage', name: 'Creative Collage', nameZh: '创意拼贴',
    idea: 'A hand-made board: paper scraps, tape, stickers and cut-out words around the product.',
    space: 'Playful layering on a paper board; elements bleed off the edges.',
    light: 'Flat with small hard shadows like paper on a table.',
    material: 'Paper grain, torn edges, translucent tape, sticker outlines.',
    typography: 'Cut-out words in boxes with alternating colors, a scribble underline.',
    goodFor: ['lifestyle, social, creative, food, journaling apps', 'social posts', 'campaigns for young audiences'],
    primitives: ['seeded torn-paper paths', 'rotated tape rects', 'burst/star stickers', 'scribble paths', 'boxed text'],
    defaultComposition: 'collage-board', defaultPresentation: 'frameless-card',
    pairsWith: ['playful', 'editorial', 'bold'],
    grantOptional: [{ effect: 'rotation', adds: 'a slightly tilted screenshot card' }],
    avoid: ['tape or stickers on the screenshot', 'clutter in the product zone'],
  },
  'future-material': {
    id: 'future-material', name: 'Future Material', nameZh: '未来材质',
    idea: 'Iridescent light and glass in a dark space: the product as a luminous object of the future.',
    space: 'A perspective grid floor recedes to a horizon; glass planes float.',
    light: 'Conic iridescent glow, luminous accent lines, gradient text.',
    material: 'Glass with bright edges, iridescent conic gradients.',
    typography: 'Geometric sans, semibold; gradient-filled headline; small mono labels.',
    goodFor: ['AI, developer, analytics, security, hardware products', 'tech launches'],
    primitives: ['conic gradients', 'perspective grid paths', 'glass rects', 'gradient text', 'plus-lighter glow'],
    defaultComposition: 'diagonal', defaultPresentation: 'device-hero',
    pairsWith: ['tech', 'bold', 'premium'],
    grantOptional: [{ effect: 'perspective', adds: 'a tilted device floating over the grid' }],
    avoid: ['rainbow overload: one iridescent object', 'thin grey text on black'],
  },
  'neo-brutalism': {
    id: 'neo-brutalism', name: 'Neo Brutalism', nameZh: '新粗野主义',
    idea: 'Loud, honest and graphic: flat color blocks, thick black outlines and hard offset shadows.',
    space: 'Hard-edged color bands and stickers; nothing blurred.',
    light: 'None; shadows are solid offsets.',
    material: 'Flat ink, thick strokes, sticker labels.',
    typography: 'Heavy uppercase or tight bold, black boxed labels.',
    goodFor: ['consumer and creator apps', 'campaigns', 'young audiences', 'productivity with attitude'],
    primitives: ['hard offset shadows', 'thick strokes', 'flat blocks', 'burst stickers', 'boxed labels'],
    defaultComposition: 'split-band', defaultPresentation: 'device-hero',
    pairsWith: ['bold', 'playful'],
    grantOptional: [{ effect: 'rotation', adds: 'a tilted device for energy' }],
    avoid: ['gradients and blur (breaks the style)', 'low-contrast pairs'],
  },
  'continuous-story': {
    id: 'continuous-story', name: 'Continuous Story', nameZh: '连续叙事',
    idea: 'A series read as one panorama: a ribbon of color and line flows across page boundaries.',
    space: 'One wide virtual canvas sliced into pages; each page holds one screen.',
    light: 'A gradient that travels along the series.',
    material: 'Flowing ribbon paths, page numbers, consistent title line.',
    typography: 'Same title position and scale on every page; numbered chapters.',
    goodFor: ['App Store screenshot sets', 'onboarding stories', 'carousels'],
    primitives: ['panorama offsets', 'flowing ribbon paths across edges', 'series gradient', 'page numbers'],
    defaultComposition: 'panorama', defaultPresentation: 'screen-sequence',
    pairsWith: ['playful', 'soft', 'minimal', 'tech'],
    avoid: ['screenshots crossing a page boundary (never allowed)', 'changing the title system between pages'],
  },
  'organic-art': {
    id: 'organic-art', name: 'Organic Art', nameZh: '有机艺术',
    idea: 'Soft natural forms: hand-feeling blobs, flowing lines and grain cradle the product.',
    space: 'Asymmetric, the product nested among overlapping organic shapes.',
    light: 'Soft, warm; shapes multiply like watercolor layers.',
    material: 'Grainy paper, translucent blobs, contour lines.',
    typography: 'Humanist or soft serif, regular–semibold, friendly.',
    goodFor: ['wellness, health, food, home, parenting, journaling', 'calm brands'],
    primitives: ['seeded smooth blob paths', 'multiply blend', 'contour wave paths', 'grain'],
    defaultComposition: 'offset-hero', defaultPresentation: 'device-hero',
    pairsWith: ['soft', 'playful', 'premium'],
    avoid: ['muddy colors from too many tints', 'blobs in front of the screenshot'],
  },
}

export type CompositionSpec = { id: CompositionId; name: string; nameZh: string; structure: string; goodFor: string[]; notes: string[] }

export const COMPOSITIONS: Record<CompositionId, CompositionSpec> = {
  'hero-center': { id: 'hero-center', name: 'Hero center', nameZh: '中心主视觉', structure: 'Title block on top, one large product on the central axis below.', goodFor: ['single hero', 'portrait store screenshots'], notes: ['Symmetric; light and decoration carry the expression.'] },
  'offset-hero': { id: 'offset-hero', name: 'Offset hero', nameZh: '偏置主体', structure: 'Product large and pushed to one side; title and supporting zone in the counter-space.', goodFor: ['explanations', 'asymmetric energy'], notes: ['Alternate sides across a series.'] },
  'split-band': { id: 'split-band', name: 'Split band', nameZh: '色带分割', structure: 'Canvas split into two color fields; the product straddles the seam.', goodFor: ['bold graphic looks', 'before/after'], notes: ['The seam height changes the mood (high = calm, low = heavy).'] },
  diagonal: { id: 'diagonal', name: 'Diagonal', nameZh: '对角动势', structure: 'A diagonal axis from title (top-left) to product (bottom-right) with supporting diagonal bands.', goodFor: ['speed, progress, tech'], notes: ['Diagonal energy comes from decoration; the product stays upright unless rotation is granted.'] },
  'layered-depth': { id: 'layered-depth', name: 'Layered depth', nameZh: '层叠景深', structure: 'Background, middle and foreground planes with different scale and blur.', goodFor: ['systems, multiple screens', 'calm sophistication'], notes: ['Foreground elements never sit on the screenshot.'] },
  'type-grid': { id: 'type-grid', name: 'Type grid', nameZh: '文字网格', structure: 'An oversized type block dominates; the product sits in a grid column.', goodFor: ['statements', 'editorial products'], notes: ['Keep the headline to a few short lines.'] },
  'collage-board': { id: 'collage-board', name: 'Collage board', nameZh: '拼贴画板', structure: 'Fragments around a slightly off-centre product on a board.', goodFor: ['social', 'lifestyle'], notes: ['Fragments stay out of the product zone.'] },
  panorama: { id: 'panorama', name: 'Panorama', nameZh: '连续全景', structure: 'One wide canvas sliced into the pages of a series.', goodFor: ['store screenshot sets', 'carousels'], notes: ['Each screenshot stays inside one page.'] },
}

export type PresentationSpec = { id: PresentationId; name: string; nameZh: string; how: string; needs: string; notes: string[] }

export const PRESENTATIONS: Record<PresentationId, PresentationSpec> = {
  'device-hero': { id: 'device-hero', name: 'Device hero', nameZh: '设备主角', how: 'One framed device (phone/tablet/browser chosen from the screenshot shape).', needs: '1 screenshot', notes: ['Screen display follows layer > page > project > preserve.'] },
  'device-pair': { id: 'device-pair', name: 'Device pair', nameZh: '双设备', how: 'Two devices at staggered heights, never overlapping without the occlusion permission.', needs: '2 screenshots (falls back to device-hero)', notes: [] },
  'frameless-card': { id: 'frameless-card', name: 'Frameless card', nameZh: '无框卡片', how: 'The screenshot as a floating card with layered shadows and a thin rim; small corner radius unless cornerRadius is granted.', needs: '1 screenshot', notes: ['Good for web/desktop and collage looks.'] },
  'card-stack': { id: 'card-stack', name: 'Card stack', nameZh: '卡片层叠', how: 'Up to three screens as cards at different depths (scale, shadow), side by side; overlapping only with the occlusion permission.', needs: '1–3 screenshots', notes: [] },
  'feature-callout': { id: 'feature-callout', name: 'Feature callout', nameZh: '功能标注', how: 'One device with up to three callout chips and leader lines that stop at the device edge; a magnified detail only with the crop permission.', needs: '1 screenshot + 1–3 feature labels', notes: ['Without labels the callouts are omitted.'] },
  'screen-sequence': { id: 'screen-sequence', name: 'Screen sequence', nameZh: '屏幕序列', how: 'Screens in reading order; in a series one per page.', needs: '1+ screenshots', notes: [] },
}

/** Suggested contrasting triples per visual style, used when candidates are generated automatically. */
export const STYLE_AFFINITY: Record<VisualStyleId, ArtDirectionId[]> = {
  minimal: ['typography-driven', 'floating-layers', 'product-sculpture', 'feature-focus'],
  premium: ['cinematic-hero', 'product-sculpture', 'typography-driven', 'floating-layers'],
  tech: ['future-material', 'feature-focus', 'floating-layers', 'cinematic-hero'],
  playful: ['neo-brutalism', 'creative-collage', 'organic-art', 'continuous-story'],
  editorial: ['typography-driven', 'creative-collage', 'feature-focus', 'product-sculpture'],
  soft: ['organic-art', 'floating-layers', 'product-sculpture', 'continuous-story'],
  bold: ['neo-brutalism', 'typography-driven', 'cinematic-hero', 'future-material'],
}

export function listArtDirections(input: { detail?: 'summary' | 'full' } = {}) {
  const summary = input.detail === 'summary'
  return {
    dimensions: {
      visualStyle: 'Look: palette relationships, type character, contrast, decoration density. See list_visual_styles (minimal, premium, tech, playful, editorial, soft, bold).',
      composition: 'Structure: where product, copy and supporting zones sit.',
      artDirection: 'Expression: space, light, material and typographic attitude.',
      presentation: 'How the screenshots appear: device, card, stack, callouts, sequence.',
    },
    artDirections: Object.values(ART_DIRECTIONS).map((spec) => (summary
      ? { id: spec.id, name: spec.name, nameZh: spec.nameZh, idea: spec.idea, goodFor: spec.goodFor, defaultComposition: spec.defaultComposition, defaultPresentation: spec.defaultPresentation }
      : spec)),
    compositions: Object.values(COMPOSITIONS),
    presentations: Object.values(PRESENTATIONS),
    combining: [
      'Pick one art direction (optionally a secondaryArtDirection that adds its light/material, not its structure), one composition, one presentation, and 0–3 visual styles (empty = the saved visual system).',
      'Defaults: each art direction names a default composition and presentation; any other combination is valid.',
      'Candidates must differ in composition and expression, not only in color or font. generate_candidates picks contrasting combinations when you do not list them.',
      'An art direction never grants anything. Tilt, perspective, crop, overlap and real corners on protected screenshots need the user\'s explicit permission (set_asset_protection); without it the composer uses the upright, uncovered version and lists what it toned down in "degraded".',
    ],
    workflow: [
      'generate_candidates for one page (2–4 combos) → render_preview {comparisonSheet:true} or open_studio → the user picks, mixes ("composition of A + light of B") or comments.',
      'manage_candidates select → the choice is saved to visualSystem.art → compose_series builds the remaining pages with the same combination.',
    ],
  }
}
