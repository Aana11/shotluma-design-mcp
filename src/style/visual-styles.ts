/**
 * Visual Style System: generic, brand-neutral design directions.
 *
 * These are flexible guidance specs, not templates. They describe how a
 * direction behaves (contrast, type character, density, background, devices)
 * and give parameter ranges, but never fix a brand palette, a font, a product
 * category or any one product's visual language. The AI derives the concrete
 * palette and type from the user's product, brand and request, then saves the
 * result in the project as its visualSystem.
 *
 * Composition (where things go) stays with list_layout_styles / generate_layout.
 */
import { VISUAL_STYLE_IDS, type VisualStyleId } from '../engine/schema.js'
import { ART_DIRECTIONS, STYLE_AFFINITY } from '../art/catalog.js'
import { thumbnailInfo } from './catalog-thumbnails.js'

export type Range = [number, number]

export type VisualStyle = {
  id: VisualStyleId
  name: string
  nameZh: string
  summary: string
  /** 适用场景 */
  goodFor: string[]
  /** Cues in a brief (product, audience, purpose, words the user uses) that point to this style. */
  signals: string[]
  /** 视觉特征 */
  traits: string[]
  /** 配色原则 — relationships, never fixed colors. */
  color: string[]
  /** 字体原则 — character and treatment, never a fixed font. */
  typography: string[]
  /** 构图建议 */
  composition: string[]
  /** 背景处理 */
  background: string[]
  /** 装饰建议 */
  decoration: string[]
  /** 设备表现方式 */
  devices: string[]
  /** 应避免的问题 */
  avoid: string[]
  /** Engine-level ranges for turning the direction into operations. Starting points, not rules. */
  parameters: {
    contrast: 'low' | 'medium' | 'high'
    headlineWeight: Range
    /** Headline size as a fraction of the canvas shorter side. */
    headlineScale: Range
    /** Headline tracking in em (letterSpacing = em × fontSize). */
    headlineTracking: Range
    caseTreatment: ('none' | 'uppercase')[]
    /** Outer margin as a fraction of the canvas shorter side. */
    marginRatio: Range
    backgrounds: ('solid' | 'gradient-linear' | 'gradient-radial' | 'pattern' | 'image')[]
    decorationDensity: 'none' | 'low' | 'medium' | 'high'
    shapes: string[]
    cornerLanguage: 'sharp' | 'soft' | 'round'
    screenDisplay: ('rectangle' | 'preserve' | 'rounded')[]
    deviceShadow: 'none' | 'soft' | 'deep' | 'hard'
  }
  /** Styles it mixes well with (first one usually dominant). */
  mixesWith: VisualStyleId[]
}

export const VISUAL_STYLES: Record<VisualStyleId, VisualStyle> = {
  minimal: {
    id: 'minimal',
    name: 'Minimal',
    nameZh: '极简主义',
    summary: 'Few elements, generous space, one clear message; the screenshot carries the visual weight.',
    goodFor: ['Utilities and productivity tools', 'Products whose UI is already clean and colorful', 'Store screenshots that must read at thumbnail size', 'Audiences that value clarity over excitement'],
    signals: ['clean', 'simple', 'focused', 'calm', 'tool', 'utility', '"let the app speak"', 'professional but not luxury'],
    traits: ['Large uninterrupted negative space', 'One accent at most', 'Strict alignment to a single margin system', 'Flat or nearly flat surfaces'],
    color: ['Near-neutral background (very light or very dark), derived from the product\'s own neutrals', 'One accent taken from the product or brand, used sparingly (≤ 5% of the canvas)', 'Text in a single dark/light value with one muted tint for secondary copy'],
    typography: ['One sans-serif family in two weights is enough', 'Medium–semibold headlines, not black; tight but not cramped tracking', 'Sentence case; avoid decorative highlights'],
    composition: ['One device or one screenshot per page, centred or anchored to one edge', 'Headline block aligned to the same margin on every page', 'Prefer layout styles centered / split'],
    background: ['Solid fill, or a gradient so subtle it reads as solid (≤ 4% lightness change)', 'No patterns or textures'],
    decoration: ['None, or one quiet geometric element (thin line, single ring) that guides the eye'],
    devices: ['Frame none/thin, or a phone/tablet frame in a neutral body color', 'rectangle or preserve display; soft, short shadow'],
    avoid: ['Filling space with decoration to look "designed"', 'More than one accent color', 'Small text far from the device', 'Huge empty bands without a deliberate focal point (validate_design flags EMPTY_ZONE)'],
    parameters: { contrast: 'medium', headlineWeight: [500, 700], headlineScale: [0.055, 0.08], headlineTracking: [-0.02, 0], caseTreatment: ['none'], marginRatio: [0.07, 0.1], backgrounds: ['solid', 'gradient-linear'], decorationDensity: 'none', shapes: ['line', 'ring'], cornerLanguage: 'soft', screenDisplay: ['rectangle', 'preserve'], deviceShadow: 'soft' },
    mixesWith: ['premium', 'editorial', 'soft'],
  },
  premium: {
    id: 'premium',
    name: 'Premium',
    nameZh: '高端质感',
    summary: 'Restrained, rich and precise: depth through light, material and spacing rather than color.',
    goodFor: ['Paid or subscription products', 'Finance, wellness, luxury, pro tools', 'Launch hero images, keynote-style banners'],
    signals: ['premium', 'luxury', 'elegant', 'high-end', 'pro', 'subscription', 'refined', '高级', '质感'],
    traits: ['Deep or warm-neutral grounds with soft light falloff', 'Precise type with generous tracking on small labels', 'Few, large, well-lit devices', 'Material cues (subtle sheen, depth) used sparingly'],
    color: ['Low-saturation palette with one refined accent (a metallic-like, jewel or warm tone derived from the brand)', 'Dark grounds: text off-white rather than pure white; light grounds: warm or cool off-white', 'Accent only on one word, rule or detail'],
    typography: ['A high-contrast serif or a crisp grotesk for headlines; quiet sans for body', 'Light–medium weights at large sizes; uppercase tracked labels for eyebrow text', 'Short headlines with deliberate line breaks'],
    composition: ['One hero device with room around it; or two at clearly different scales', 'Symmetric or calm asymmetric balance', 'Prefer centered / side / split'],
    background: ['Radial or very soft linear gradient creating a pool of light behind the device', 'Optional faint large-scale texture; never busy patterns'],
    decoration: ['Fine rules, hairline rings, a single soft glow shape at low opacity', 'Never playful shapes (stars, bursts)'],
    devices: ['Phone/tablet/laptop frames with dark or brand-neutral metal-like body color, depth 0.2–0.5', 'rounded display (with the user\'s grant) or preserve; deep, soft shadow'],
    avoid: ['Gold-on-black clichés unless the brand asks for it', 'Too many weights or effects', 'Saturated multi-color gradients', 'Crowding: premium needs air'],
    parameters: { contrast: 'medium', headlineWeight: [300, 600], headlineScale: [0.06, 0.085], headlineTracking: [-0.02, 0.01], caseTreatment: ['none', 'uppercase'], marginRatio: [0.08, 0.12], backgrounds: ['gradient-radial', 'gradient-linear', 'solid'], decorationDensity: 'low', shapes: ['line', 'ring', 'ellipse'], cornerLanguage: 'soft', screenDisplay: ['rounded', 'preserve'], deviceShadow: 'deep' },
    mixesWith: ['minimal', 'editorial', 'tech'],
  },
  tech: {
    id: 'tech',
    name: 'Tech / Futuristic',
    nameZh: '科技未来',
    summary: 'Precise, luminous and systematic: grids, glows and data-like detail around crisp devices.',
    goodFor: ['Developer tools, AI products, analytics, security, hardware companions', 'Feature launches emphasising speed or intelligence'],
    signals: ['AI', 'smart', 'fast', 'developer', 'data', 'cloud', 'automation', 'future', '科技', '智能'],
    traits: ['Dark grounds with luminous accents, or crisp light grounds with technical line work', 'Grid or dot systems that suggest structure', 'Monospace or geometric details in small labels'],
    color: ['Dark neutral (blue-black, graphite) or very light cool ground', 'One or two luminous accents (cyan, violet, electric green, or the brand\'s own hue pushed brighter)', 'Glows as gradients from accent to transparent, never flat neon blocks'],
    typography: ['Geometric or grotesk sans; optional monospace for tags and numbers', 'Semibold–bold headlines, slightly tight tracking', 'Numbers and short technical labels can carry hierarchy'],
    composition: ['Strong alignment and a visible underlying grid', 'Multi-device or stepped arrangements suggest systems (multi, grid, stagger)', 'Diagonal energy is fine when rotation is granted'],
    background: ['Linear/radial gradient from deep neutral with an accent glow', 'grid or dots pattern at low opacity (≤ 0.12)'],
    decoration: ['Thin lines, rings, arrows, spark shapes in the accent', 'Glow ellipses behind devices at 0.15–0.35 opacity'],
    devices: ['thin / none frames or dark phone/laptop bodies; browser/window for web products', 'rounded or rectangle display; deep shadow or accent-tinted glow'],
    avoid: ['Generic "matrix" or circuit-board clichés', 'Too many neon colors', 'Glow bleeding onto screenshots (validate_design catches it)', 'Unreadable thin text on dark grounds'],
    parameters: { contrast: 'high', headlineWeight: [600, 800], headlineScale: [0.06, 0.085], headlineTracking: [-0.025, 0], caseTreatment: ['none', 'uppercase'], marginRatio: [0.06, 0.08], backgrounds: ['gradient-linear', 'gradient-radial', 'pattern'], decorationDensity: 'medium', shapes: ['line', 'ring', 'arrow', 'spark', 'ellipse'], cornerLanguage: 'sharp', screenDisplay: ['rounded', 'rectangle'], deviceShadow: 'deep' },
    mixesWith: ['bold', 'premium', 'minimal'],
  },
  playful: {
    id: 'playful',
    name: 'Playful / Creative',
    nameZh: '活力创意',
    summary: 'Energetic, friendly and expressive: saturated color, lively shapes and rhythm across a series.',
    goodFor: ['Consumer, social, kids/family, games, habit and lifestyle apps', 'Social posts and campaign visuals', 'Young or broad audiences'],
    signals: ['fun', 'friendly', 'young', 'social', 'creative', 'colorful', 'community', '活力', '有趣'],
    traits: ['Saturated, complementary color blocks', 'Rounded, organic or sticker-like shapes', 'Visible rhythm: alternating colors or positions page to page'],
    color: ['2–3 saturated hues derived from the product, plus a neutral for text', 'Background color can change per page in a planned sequence', 'Keep text contrast high on every color'],
    typography: ['Rounded or friendly sans, heavy weights', 'One word highlighted with a colored box or color change (scarcely)', 'Larger, punchier headlines; short words'],
    composition: ['Duo and stagger arrangements, devices at different heights', 'Decoration overlapping canvas edges for movement', 'Tilted devices only with the user\'s rotation grant'],
    background: ['Solid bold colors or two-stop gradients', 'Optional dots/waves pattern'],
    decoration: ['blob, star, burst, spark, wave, pill shapes in accent colors', 'Medium–high density, but never touching the screenshot'],
    devices: ['phone/tablet frames in a color drawn from the palette or white', 'rounded or preserve display; hard offset shadow (y-offset, low blur) or soft shadow'],
    avoid: ['Rainbow palettes without a system', 'Decoration covering screenshots', 'Childish type for adult audiences', 'Different random colors on every page'],
    parameters: { contrast: 'high', headlineWeight: [700, 900], headlineScale: [0.07, 0.1], headlineTracking: [-0.02, 0], caseTreatment: ['none'], marginRatio: [0.05, 0.08], backgrounds: ['solid', 'gradient-linear', 'pattern'], decorationDensity: 'high', shapes: ['blob', 'star', 'burst', 'spark', 'wave', 'pill', 'ellipse'], cornerLanguage: 'round', screenDisplay: ['rounded', 'preserve'], deviceShadow: 'hard' },
    mixesWith: ['bold', 'soft'],
  },
  editorial: {
    id: 'editorial',
    name: 'Editorial',
    nameZh: '编辑排版',
    summary: 'Magazine-like typography leads: strong type hierarchy, columns and deliberate asymmetry.',
    goodFor: ['Reading, news, journaling, writing, education, culture and content apps', 'Brand storytelling, long series with a narrative'],
    signals: ['story', 'content', 'reading', 'magazine', 'journal', 'thoughtful', 'culture', '排版', '杂志'],
    traits: ['Type as the main visual', 'Clear column grid, asymmetric balance', 'Small details: numbering, rules, captions, eyebrow labels'],
    color: ['Paper-like or ink-like grounds (warm off-white, deep ink) derived from the product', 'Mostly monochrome with one ink accent', 'Color used as a quiet structural signal (rules, numbers)'],
    typography: ['Serif or high-contrast display face for headlines paired with a neutral sans', 'Large size contrast between headline and captions', 'Page numbers / eyebrow labels in small tracked caps'],
    composition: ['Side or split layouts with text in a column', 'Headline can be very large and break across lines intentionally', 'Consistent numbering and positions across a series'],
    background: ['Solid paper/ink tones; optional subtle grid or diagonal texture at very low opacity'],
    decoration: ['Rules (line shapes), numbers, small arrows', 'No blobs or bursts'],
    devices: ['thin / none frames or quiet neutral bodies', 'rectangle or preserve display; minimal or no shadow'],
    avoid: ['Too many fonts', 'Centered everything (editorial thrives on alignment)', 'Long paragraphs: still one idea per page'],
    parameters: { contrast: 'medium', headlineWeight: [400, 700], headlineScale: [0.065, 0.1], headlineTracking: [-0.03, 0], caseTreatment: ['none', 'uppercase'], marginRatio: [0.06, 0.09], backgrounds: ['solid', 'pattern'], decorationDensity: 'low', shapes: ['line', 'arrow', 'rect'], cornerLanguage: 'sharp', screenDisplay: ['rectangle', 'preserve'], deviceShadow: 'none' },
    mixesWith: ['minimal', 'premium', 'bold'],
  },
  soft: {
    id: 'soft',
    name: 'Soft / Natural',
    nameZh: '柔和自然',
    summary: 'Gentle, warm and calming: pastel or earthy tones, soft light, rounded forms.',
    goodFor: ['Health, wellness, meditation, parenting, food, home, journaling', 'Audiences that respond to reassurance'],
    signals: ['calm', 'gentle', 'warm', 'natural', 'organic', 'care', 'healthy', 'cozy', '温柔', '自然'],
    traits: ['Low-contrast pastel or earthy palette', 'Soft gradients and diffuse shadows', 'Rounded shapes and generous corner radii'],
    color: ['Muted tints of the product\'s hues; earthy neutrals (sand, clay, sage) if the brand allows', 'Text in a deep tone of the palette rather than black', 'Accent slightly more saturated than the ground, never neon'],
    typography: ['Rounded or humanist sans, or a soft serif for headlines', 'Regular–semibold weights, comfortable line height', 'Sentence case, friendly wording'],
    composition: ['Centered or duo arrangements with breathing room', 'Organic shapes behind devices to group them'],
    background: ['Two- or three-stop soft gradients, radial light spots', 'Optional waves pattern at very low opacity'],
    decoration: ['blob, wave, ellipse, arch shapes at low opacity', 'Low–medium density'],
    devices: ['phone/tablet frames in light or palette-tinted bodies', 'preserve or rounded display; large, very soft shadow'],
    avoid: ['Washed-out text contrast (check validate_design contrast issues)', 'Muddy colors from mixing too many tints', 'Hard black shadows'],
    parameters: { contrast: 'low', headlineWeight: [500, 700], headlineScale: [0.06, 0.085], headlineTracking: [-0.01, 0], caseTreatment: ['none'], marginRatio: [0.07, 0.1], backgrounds: ['gradient-linear', 'gradient-radial', 'solid'], decorationDensity: 'medium', shapes: ['blob', 'wave', 'ellipse', 'arch'], cornerLanguage: 'round', screenDisplay: ['preserve', 'rounded'], deviceShadow: 'soft' },
    mixesWith: ['minimal', 'playful', 'premium'],
  },
  bold: {
    id: 'bold',
    name: 'Bold',
    nameZh: '大胆视觉',
    summary: 'Maximum impact: oversized type, strong color blocks, high contrast and confident crops of space.',
    goodFor: ['Launches, campaigns, competitive store listings', 'Fitness, sports, music, events, promotions', 'Ads that must stop the scroll'],
    signals: ['bold', 'impact', 'launch', 'stand out', 'energetic', 'loud', 'campaign', '冲击', '醒目'],
    traits: ['Oversized headlines, sometimes larger than the device', 'Two-color blocking, hard edges', 'Strong figure–ground contrast'],
    color: ['One dominant saturated or deep color + one contrasting accent + black/white', 'Color blocks rather than gradients', 'Every text/background pair at high contrast'],
    typography: ['Heavy condensed or wide grotesk; black weights', 'Uppercase or tight tracking for punch', 'Very short headlines (2–4 words)'],
    composition: ['Split layouts with a big color block, devices anchored to an edge', 'Headline as a graphic element spanning the canvas width', 'Contrast of scale between headline and copy'],
    background: ['Solid colors or hard-edged two-tone splits (rect shapes as blocks)', 'Diagonal pattern sparingly'],
    decoration: ['rect blocks, arrows, burst, line shapes', 'Few but large elements'],
    devices: ['phone frames in black/white or the accent color, depth for presence', 'rounded or rectangle display; hard shadow or none'],
    avoid: ['Too many messages per page', 'Text on low-contrast color blocks', 'Decoration competing with the headline'],
    parameters: { contrast: 'high', headlineWeight: [800, 1000], headlineScale: [0.085, 0.13], headlineTracking: [-0.04, 0.02], caseTreatment: ['uppercase', 'none'], marginRatio: [0.05, 0.07], backgrounds: ['solid', 'pattern'], decorationDensity: 'medium', shapes: ['rect', 'arrow', 'burst', 'line'], cornerLanguage: 'sharp', screenDisplay: ['rounded', 'rectangle'], deviceShadow: 'hard' },
    mixesWith: ['playful', 'tech', 'editorial'],
  },
}

/** The three non-library entry points to a direction. */
export const DESIGN_DIRECTIONS = {
  auto: 'AI decides: analyse product, purpose, audience and brand, pick (or mix) styles, state the choice and its reason in one or two sentences, save it as visualSystem {direction:"auto"} and build. Use when the user says "you decide" or asks to generate directly.',
  custom: 'User-described: translate the user\'s own words (mood, colors, references in text) into a visualSystem {direction:"custom"}, mapping to the nearest library styles in "styles" when helpful. Ask only about real gaps.',
  reference: 'From a reference: the user shares an image, site or brand they like. Extract principles (palette relationships, contrast, type character, density, composition, device treatment) into visualSystem {direction:"reference", reference:{notes}}. Never copy logos, trademarks, characters or distinctive artwork, and never reproduce another product\'s identity. A reference image may be imported with purpose "image" and listed in reference.assetIds; it is not placed on pages unless the user asks.',
} as const

/** The user-facing direction workflow, shared by the tool output, guidelines and skill. */
export const DIRECTION_WORKFLOW = [
  'Open visual brief: explore. Complete visual direction or explicit delegation: fast. Requested guidance or a key ambiguity: guided.',
  'Choose suitable combinations using the product, purpose, screenshot proportions, colors and density.',
  'Explore: generate three contrasting options and render them on the same canvas, screenshots and copy. Offer Studio and chat selection.',
  'After the user confirms or delegates, record the decision and promote that editable option with manage_candidates.',
  'Reuse the confirmed visualSystem for related pages and later edits. To restyle, keep composition and presentation and change visualStyles.',
] as const

const STYLE_ZH: Record<VisualStyleId, { summaryZh: string; goodForZh: string[] }> = {
  minimal: { summaryZh: '用留白、简洁配色和清晰的标题突出产品。', goodForZh: ['效率工具', '应用商店缩略图', '界面细节展示'] },
  premium: { summaryZh: '柔和光线、克制的用色和精致的材质感。', goodForZh: ['订阅产品', '金融与专业工具', '新品发布'] },
  tech: { summaryZh: '以发光材质、空间线条和高对比呈现科技感。', goodForZh: ['开发工具', '数据分析', 'AI 与硬件'] },
  playful: { summaryZh: '用鲜明色彩、有节奏的形状和轻松的字体表达活力。', goodForZh: ['社交平台', '亲子与生活应用', '活动宣传'] },
  editorial: { summaryZh: '用杂志式字阶、网格和非对称留白组织内容。', goodForZh: ['阅读与新闻', '文化教育', '品牌故事'] },
  soft: { summaryZh: '用自然色、轻柔形式和漫射光营造安静感。', goodForZh: ['健康与生活', '日记', '冥想'] },
  bold: { summaryZh: '用大标题、大色块和高对比聚焦一个卖点。', goodForZh: ['产品发布', '体育与音乐', '广告与促销'] },
}

export function listVisualStyles(input: { ids?: string[]; detail?: 'summary' | 'full' } = {}) {
  const wanted = input.ids && input.ids.length > 0 ? input.ids : [...VISUAL_STYLE_IDS]
  const unknown = wanted.filter((id) => !(VISUAL_STYLE_IDS as readonly string[]).includes(id))
  const styles = wanted
    .filter((id): id is VisualStyleId => (VISUAL_STYLE_IDS as readonly string[]).includes(id))
    .map((id) => VISUAL_STYLES[id])
    .map((style) => (input.detail === 'summary'
      ? { id: style.id, name: style.name, nameZh: style.nameZh, summary: style.summary, goodFor: style.goodFor, signals: style.signals, mixesWith: style.mixesWith }
      : style))
    .map((style) => ({
      ...style, ...STYLE_ZH[style.id], ...thumbnailInfo('style', style.id),
      recommendedCombinations: STYLE_AFFINITY[style.id].slice(0, 3).map((artDirection) => ({
        artDirection, composition: ART_DIRECTIONS[artDirection].defaultComposition, presentation: ART_DIRECTIONS[artDirection].defaultPresentation,
      })),
    }))
  return {
    styles,
    ...(unknown.length > 0 ? { unknownIds: unknown } : {}),
    directions: DESIGN_DIRECTIONS,
    workflow: DIRECTION_WORKFLOW,
    studioRecommendation: { offer: true, launch: 'on_request' },
    mixing: 'Mix at most three styles; the first is dominant (palette and type), others contribute specific traits (e.g. premium + editorial = premium palette and light, editorial type and columns). State which trait comes from which style.',
    principles: [
      'Styles are guidance, not templates: derive concrete colors and fonts from the product, brand and request; the library fixes no brand palette, font or product category.',
      'Composition stays with list_layout_styles / generate_layout; a visual style changes look, not where things go.',
      'Screen display per device: rectangle (original rectangle), preserve (rounded display, whole screenshot kept), rounded (real device corners; needs the user\'s cornerRadius grant on protected screenshots).',
      'Save the chosen system with set_visual_system so later pages, re-edits and series reuse it.',
    ],
    visualSystemFields: 'set_visual_system {visualSystem:{direction:"preset"|"auto"|"custom"|"reference", styles:[ids], name?, summary?, rationale?, status:"proposed"|"confirmed", confirmation?, reference?:{notes,assetIds?}, palette:{background,text,mutedText,accent,…}, typography:{heading?:{fontFamily,fontWeight?,letterSpacing(em)?,lineHeight?,textTransform?}, body?, accent?, headlineScale?, subheadlineRatio?}, background?:{fill?,pattern?,notes?}, decoration?:{density?,shapes?,notes?}, device?:{frame?,color?,screenDisplay?,shadow?,depth?}, layout?:{marginRatio?,textPosition?,layoutStyles?}, rules:[…]}} or {patch:{…}}.',
  }
}
