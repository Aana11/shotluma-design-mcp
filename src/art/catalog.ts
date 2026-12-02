/**
 * Art direction knowledge: the Composition, Art Direction and Presentation dimensions.
 * (The Visual Style dimension is the existing library in style/visual-styles.ts.)
 *
 * Every entry is design knowledge (principles, fit, primitives, risks) AND has a matching
 * procedural implementation in art/composer.ts. Nothing here fixes a color, a font or a brand:
 * colors come from the product's screenshots or the saved visual system.
 */
import type { ArtDirectionId, CompositionId, PresentationId, VisualStyleId } from '../engine/schema.js'

import { thumbnailInfo } from '../style/catalog-thumbnails.js'
import { listDeviceLayouts } from './device-layout-catalog.js'

export type ArtDirectionSpec = {
  id: ArtDirectionId
  name: string
  nameZh: string
  idea: string
  ideaZh: string
  goodForZh: string[]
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
    ideaZh: '像电影剧照一样布光的单一产品镜头：暗场、一束强光、氛围感。',
    goodForZh: ['发布主视觉', '高端订阅产品', '最核心的单一卖点', '深色界面产品'],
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
    ideaZh: '界面悬浮在安静的空间里，不同深度的半透明层面暗示完整的系统。',
    goodForZh: ['效率与金融应用', '功能总览', '多屏产品'],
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
    ideaZh: '文字本身就是画面：超大标题构成构图，产品作为回应。',
    goodForZh: ['内容、阅读、教育、日记类产品', '品牌主张', '有一句好文案的活动'],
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
    ideaZh: '把设备当作摄影棚里基座上的展品来呈现，像博物馆藏品。',
    goodForZh: ['硬件配套应用', '高端工具', '发布公告'],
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
    ideaZh: '讲清一个功能：产品旁用带编号的标注和引线指出重点。',
    goodForZh: ['应用商店第 2 张起的截图', '功能发布', '教程式说明'],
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
    ideaZh: '手作拼贴板：纸片、胶带、贴纸和剪贴字围绕产品。',
    goodForZh: ['生活方式、社交、创意、美食、日记类应用', '社交媒体图', '面向年轻用户的活动'],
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
    ideaZh: '暗场中的虹彩光与玻璃：让产品成为来自未来的发光物体。',
    goodForZh: ['AI、开发者、数据分析、安全、硬件类产品', '科技发布'],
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
    ideaZh: '响亮、直接、图形化：平涂色块、粗黑描边和硬投影。',
    goodForZh: ['消费与创作者应用', '营销活动', '年轻用户', '有态度的效率工具'],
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
    ideaZh: '一组图读成一幅长卷：色带与线条跨越页面边界连续流动。',
    goodForZh: ['应用商店截图组', '引导页故事', '轮播图'],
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
    ideaZh: '柔和的自然形态：手感的色块、流动的线条和颗粒质感包裹产品。',
    goodForZh: ['健康、身心、美食、家居、育儿、日记', '温和的品牌'],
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

export type CompositionSpec = { id: CompositionId; name: string; nameZh: string; structure: string; structureZh: string; goodFor: string[]; notes: string[] }

export const COMPOSITIONS: Record<CompositionId, CompositionSpec> = {
  'hero-center': { id: 'hero-center', name: 'Hero center', nameZh: '中心主视觉', structure: 'Title block on top, one large product on the central axis below.', structureZh: '标题在上，一个大尺寸产品位于中轴线下方。', goodFor: ['single hero', 'portrait store screenshots'], notes: ['Symmetric; light and decoration carry the expression.'] },
  'offset-hero': { id: 'offset-hero', name: 'Offset hero', nameZh: '偏置主体', structure: 'Product large and pushed to one side; title and supporting zone in the counter-space.', structureZh: '产品放大并偏向一侧，标题和辅助信息位于留白一侧。', goodFor: ['explanations', 'asymmetric energy'], notes: ['Alternate sides across a series.'] },
  'split-band': { id: 'split-band', name: 'Split band', nameZh: '色带分割', structure: 'Canvas split into two color fields; the product straddles the seam.', structureZh: '画面分成两块色域，产品跨在分界线上。', goodFor: ['bold graphic looks', 'before/after'], notes: ['The seam height changes the mood (high = calm, low = heavy).'] },
  diagonal: { id: 'diagonal', name: 'Diagonal', nameZh: '对角动势', structure: 'A diagonal axis from title (top-left) to product (bottom-right) with supporting diagonal bands.', structureZh: '从左上标题到右下产品的对角轴线，配合斜向色带。', goodFor: ['speed, progress, tech'], notes: ['Diagonal energy comes from decoration; the product stays upright unless rotation is granted.'] },
  'layered-depth': { id: 'layered-depth', name: 'Layered depth', nameZh: '层叠景深', structure: 'Background, middle and foreground planes with different scale and blur.', structureZh: '背景、中景、前景三个层面，尺度与模糊各不相同。', goodFor: ['systems, multiple screens', 'calm sophistication'], notes: ['Foreground elements never sit on the screenshot.'] },
  'type-grid': { id: 'type-grid', name: 'Type grid', nameZh: '文字网格', structure: 'An oversized type block dominates; the product sits in a grid column.', structureZh: '超大文字块主导画面，产品放在网格的一栏中。', goodFor: ['statements', 'editorial products'], notes: ['Keep the headline to a few short lines.'] },
  'collage-board': { id: 'collage-board', name: 'Collage board', nameZh: '拼贴画板', structure: 'Fragments around a slightly off-centre product on a board.', structureZh: '略偏离中心的产品周围散布拼贴碎片。', goodFor: ['social', 'lifestyle'], notes: ['Fragments stay out of the product zone.'] },
  panorama: { id: 'panorama', name: 'Panorama', nameZh: '连续全景', structure: 'One wide canvas sliced into the pages of a series.', structureZh: '一张宽画布切成系列中的多页。', goodFor: ['store screenshot sets', 'carousels'], notes: ['Each screenshot stays inside one page.'] },
}

export type PresentationSpec = { id: PresentationId; name: string; nameZh: string; how: string; howZh: string; needs: string; notes: string[] }

export const PRESENTATIONS: Record<PresentationId, PresentationSpec> = {
  'device-hero': { id: 'device-hero', name: 'Device hero', nameZh: '设备主角', how: 'One framed device (phone/tablet/browser chosen from the screenshot shape).', howZh: '一台带边框的设备（根据截图形状选择手机、平板或浏览器）。', needs: '1 screenshot', notes: ['Screen display follows layer > page > project > preserve.'] },
  'device-pair': { id: 'device-pair', name: 'Device pair', nameZh: '双设备', how: 'Two devices at staggered heights, never overlapping without the occlusion permission.', howZh: '两台设备高低错落，未授权遮挡时绝不重叠。', needs: '2 screenshots (falls back to device-hero)', notes: [] },
  'frameless-card': { id: 'frameless-card', name: 'Frameless card', nameZh: '无框卡片', how: 'The screenshot as a floating card with layered shadows and a thin rim; small corner radius unless cornerRadius is granted.', howZh: '截图作为悬浮卡片，带层叠阴影和细边；未授权时圆角很小。', needs: '1 screenshot', notes: ['Good for web/desktop and collage looks.'] },
  'card-stack': { id: 'card-stack', name: 'Card stack', nameZh: '卡片层叠', how: 'Up to three screens as cards at different depths (scale, shadow), side by side; overlapping only with the occlusion permission.', howZh: '最多三屏卡片位于不同深度并排排列；只有授权遮挡时才会重叠。', needs: '1–3 screenshots', notes: [] },
  'feature-callout': { id: 'feature-callout', name: 'Feature callout', nameZh: '功能标注', how: 'One device with up to three callout chips and leader lines that stop at the device edge; a magnified detail only with the crop permission.', howZh: '一台设备配最多三个标注和引线，引线止于设备边缘；授权裁切后才显示局部放大。', needs: '1 screenshot + 1–3 feature labels', notes: ['Without labels the callouts are omitted.'] },
  'screen-sequence': { id: 'screen-sequence', name: 'Screen sequence', nameZh: '屏幕序列', how: 'Screens in reading order; in a series one per page.', howZh: '按阅读顺序展示多屏；在系列中每页一屏。', needs: '1+ screenshots', notes: [] },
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
    studioRecommendation: { offer: true, launch: 'on_request' },
    dimensions: {
      visualStyle: 'Look: palette relationships, type character, contrast, decoration density. See list_visual_styles (minimal, premium, tech, playful, editorial, soft, bold).',
      composition: 'Structure: where product, copy and supporting zones sit.',
      artDirection: 'Expression: space, light, material and typographic attitude.',
      presentation: 'How the screenshots appear: device, card, stack, callouts, sequence.',
    },
    artDirections: Object.values(ART_DIRECTIONS).map((spec) => (summary
      ? { id: spec.id, name: spec.name, nameZh: spec.nameZh, idea: spec.idea, ideaZh: spec.ideaZh, goodFor: spec.goodFor, goodForZh: spec.goodForZh, defaultComposition: spec.defaultComposition, defaultPresentation: spec.defaultPresentation, ...thumbnailInfo('art', spec.id) }
      : { ...spec, ...thumbnailInfo('art', spec.id) })),
    compositions: Object.values(COMPOSITIONS).map((spec) => ({ ...spec, ...thumbnailInfo('composition', spec.id) })),
    presentations: Object.values(PRESENTATIONS).map((spec) => ({ ...spec, ...thumbnailInfo('presentation', spec.id) })),
    deviceLayouts: listDeviceLayouts(),
    combining: [
      'Pick one art direction (optionally a secondaryArtDirection that adds its light/material, not its structure), one composition, one presentation, and 0–3 visual styles (empty = the saved visual system).',
      'Defaults: each art direction names a default composition and presentation; any other combination is valid.',
      'Candidates must differ in composition and expression, not only in color or font. generate_candidates picks contrasting combinations when you do not list them.',
      'An art direction never grants anything. Tilt, perspective, crop, overlap and real corners on protected screenshots need the user\'s explicit permission (set_asset_protection); without it the composer uses the upright, uncovered version and lists what it toned down in "degraded".',
    ],
    workflow: [
      'Explore: generate_candidates (default three), render_preview, then offer the preview links and Studio or chat selection.',
      'After a choice or explicit delegation: manage_candidates select and promote, then compose_series for the remaining pages.',
    ],
  }
}
