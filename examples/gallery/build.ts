/**
 * Builds the design gallery end to end through the MCP server over stdio, exactly
 * as an AI client would: create_project → import_assets → set_visual_system →
 * apply_operations → render_preview → validate_design → export_design.
 *
 * The design decisions (copy, palette, type, composition) were written by an AI
 * assistant (Claude) and are replayed here verbatim; the engine only rendered,
 * measured, validated and exported them. Nothing is drawn by an image model.
 *
 *   npm run gallery        (builds the engine first)
 *
 * Writes, per case: examples/gallery/<slug>/project (editable project: design.json +
 * byte-identical source assets), export/ (full-size PNGs, git-ignored),
 * verification.json, and compressed display images in docs/media/gallery/.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import sharp from 'sharp'
import { deviceGeometry } from '../../src/engine/geometry.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..', '..')
const sources = path.join(here, 'sources')
const media = path.join(root, 'docs', 'media', 'gallery')
const src = (name: string) => {
  const file = path.join(sources, name)
  if (!fs.existsSync(file)) throw new Error(`Missing source ${file}. The 番迹 screenshots are not in the repository; put them in examples/gallery/sources/fanji/ (git-ignored) or point the cases at sources/demo/.`)
  return file
}

type Json = Record<string, any>
type Op = Record<string, unknown>

const client = new Client({ name: 'gallery-builder', version: '1.0.0' })
await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, 'dist', 'cli.js'), '--allow', here], stderr: 'inherit' }))

async function call(name: string, args: Json): Promise<Json> {
  const result = await client.callTool({ name, arguments: args }) as { content: { type: string; text?: string }[]; isError?: boolean }
  const json = JSON.parse(result.content.find((item) => item.type === 'text')?.text ?? '{}') as Json
  if (result.isError) throw new Error(`${name}: ${json['code']} ${json['message']}`)
  return json
}

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

const SANS = '"Segoe UI", "Helvetica Neue", Arial, "Noto Sans SC", "Microsoft YaHei", sans-serif'
const BLACK = '"Segoe UI Black", "Segoe UI", Arial, sans-serif'
const DISPLAY = 'Bahnschrift, "Segoe UI", Arial, sans-serif'
const SERIF = 'Sitka, Georgia, "Times New Roman", "Noto Serif SC", serif'
const ZH = '"Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
const PHONE_ASPECT = 1179 / 2556

const text = (id: string, value: string, x: number, y: number, width: number, style: Json, extra: Json = {}) =>
  ({ op: 'add_layer', layer: { id, type: 'text', text: value, x, y, width, style: { fontFamily: SANS, ...style }, ...extra } })
const shape = (id: string, kind: string, x: number, y: number, width: number, height: number, fill: unknown, extra: Json = {}) =>
  ({ op: 'add_layer', layer: { id, type: 'shape', shape: kind, x, y, width, height, fill, ...extra } })
const device = (id: string, assetId: string, frame: string, x: number, y: number, width: number, frameOptions: Json = {}, extra: Json = {}) =>
  ({ op: 'add_layer', layer: { id, type: 'device', assetId, frame, x, y, width, frameOptions, ...extra } })
const image = (id: string, assetId: string, x: number, y: number, width: number, extra: Json = {}) =>
  ({ op: 'add_layer', layer: { id, type: 'image', assetId, x, y, width, ...extra } })
const shadow = (y: number, blur: number, color: string) => ({ x: 0, y, blur, spread: 0, color })
const linear = (angle: number, ...stops: [string, number][]) => ({ type: 'linear', angle, stops: stops.map(([color, at]) => ({ color, at })) })
const radial = (cx: number, cy: number, ...stops: [string, number][]) => ({ type: 'radial', cx, cy, stops: stops.map(([color, at]) => ({ color, at })) })
const onPage = (pageId: string, ops: Op[]) => ops.map((op) => ({ ...op, pageId }))
const phoneHeight = (width: number, screenDisplay = 'preserve', frame = 'phone', aspect = PHONE_ASPECT) =>
  deviceGeometry(frame as never, width, aspect, { screenDisplay: screenDisplay as never }).height

type Case = {
  slug: string
  title: string
  titleZh: string
  styles: string[]
  prompt: string
  promptZh: string
  pages: { name: string; width: number; height: number }[]
  assets: [key: string, file: string][]
  /** Effects the (quoted) prompt explicitly asks for; recorded as protection grants with that quote. */
  grants?: { asset: string; effect: string; authorization: string }[]
  visualSystem: Json
  build: (ids: Record<string, string>, pages: string[]) => Op[]
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

const ASPECT = 1320 / 2848
const ph = (width: number, display = 'preserve', frame = 'phone') => phoneHeight(width, display, frame, ASPECT)
const SERIF_ZH = '"Noto Serif SC", "Songti SC", SimSun, serif'
const ORANGE = '#FF6A2B'

const cases: Case[] = [
  {
    slug: '01-minimal',
    title: 'Minimal — App Store hero',
    titleZh: '极简 — 应用商店首图',
    styles: ['minimal'],
    prompt: 'Use discover.png to make a 1290×2796 App Store hero image. Minimal: warm off-white, generous space, one large phone, the app\'s own orange as the only accent. Keep the screenshot exactly as it is.',
    promptZh: '用 discover.png 做一张 1290×2796 的应用商店首图。极简：暖白背景、大量留白、一台大尺寸手机，只用 App 自身的橙色作为点缀。截图保持原样。',
    pages: [{ name: '首图', width: 1290, height: 2796 }],
    assets: [['discover', 'fanji/discover.png']],
    visualSystem: {
      direction: 'preset', styles: ['minimal'], name: '暖白极简', status: 'confirmed', confirmation: 'User: "Minimal: warm off-white … one large phone"',
      palette: { background: '#F6F4F0', text: '#1A1A1A', mutedText: '#77736B', accent: ORANGE },
      typography: { heading: { fontFamily: ZH, fontWeight: 700, letterSpacing: -0.01 }, body: { fontFamily: ZH, fontWeight: 400 } },
      device: { frame: 'phone', color: '#E4E0D8', screenDisplay: 'preserve' }, decoration: { density: 'none' }, layout: { marginRatio: 0.08 },
      rules: ['一页一台手机', '橙色只用于眉标'],
    },
    build: (ids, [p]) => {
      const w = 900
      return onPage(p!, [
        { op: 'set_background', background: { type: 'solid', color: '#F6F4F0' } },
        text('eyebrow', '追番助手', 105, 210, 1080, { fontFamily: ZH, fontSize: 36, fontWeight: 700, color: '#C2410C', align: 'center', letterSpacing: 10 }),
        text('headline', '想看的番，\n一眼就找到', 105, 280, 1080, { fontFamily: ZH, fontSize: 132, fontWeight: 700, color: '#1A1A1A', align: 'center', lineHeight: 1.16 }),
        text('sub', '排行、频道、每日放送，首页一站直达', 105, 620, 1080, { fontFamily: ZH, fontSize: 50, color: '#77736B', align: 'center' }),
        device('phone', ids['discover']!, 'phone', (1290 - w) / 2, 2796 - ph(w) - 110, w, { color: '#E4E0D8', screenDisplay: 'preserve' }, { shadow: shadow(40, 90, 'rgba(60,40,20,0.18)') }),
      ])
    },
  },
  {
    slug: '02-dark-premium',
    title: 'Dark Premium — annual awards',
    titleZh: '暗色高级 — 年度年鉴',
    styles: ['premium'],
    prompt: 'Make a dark, premium 1290×2796 store image from awards-2025.png: deep night background, serif headline, champagne-gold hairlines and a soft glow behind the phone. Real device rounded screen corners are fine.',
    promptZh: '用 awards-2025.png 做一张暗色高级的 1290×2796 商店图：深夜色背景、衬线标题、香槟金细线、手机后方柔光。屏幕可以使用真实设备圆角。',
    pages: [{ name: '年鉴', width: 1290, height: 2796 }],
    assets: [['awards', 'fanji/awards-2025.png']],
    grants: [{ asset: 'awards', effect: 'cornerRadius', authorization: 'User: "Real device rounded screen corners are fine."' }],
    visualSystem: {
      direction: 'preset', styles: ['premium'], name: '夜色香槟金', status: 'confirmed', confirmation: 'User: "dark, premium … champagne-gold hairlines"',
      palette: { background: '#0E0C16', text: '#F4EFE6', mutedText: '#B7AFA0', accent: '#D9B26F' },
      typography: { heading: { fontFamily: SERIF_ZH, fontWeight: 600 }, body: { fontFamily: ZH, fontWeight: 400 } },
      background: { fill: radial(0.5, 0.64, ['#3B3152', 0], ['#17131F', 0.5], ['#0E0C16', 1]) },
      device: { frame: 'phone', color: '#1C1B22', screenDisplay: 'rounded', depth: 0.3 }, decoration: { density: 'low', shapes: ['ring', 'line'] },
      rules: ['金色只用于眉标与细线', '标题衬线，正文无衬线'],
    },
    build: (ids, [p]) => {
      const w = 900
      const y = 2796 - ph(w, 'rounded') - 150
      return onPage(p!, [
        { op: 'set_background', background: { type: 'gradient', gradient: radial(0.5, 0.64, ['#3B3152', 0], ['#17131F', 0.5], ['#0E0C16', 1]) } },
        shape('ring', 'ring', 70, y + 300, 1150, 1150, '#D9B26F', { opacity: 0.25, stroke: { width: 2, color: '#D9B26F' } }),
        text('eyebrow', 'ANNUAL  ·  年度回顾', 105, 220, 1080, { fontFamily: ZH, fontSize: 32, fontWeight: 600, color: '#D9B26F', align: 'center', letterSpacing: 10 }),
        text('headline', '一年好番，\n都收进年鉴', 105, 290, 1080, { fontFamily: SERIF_ZH, fontSize: 132, fontWeight: 600, color: '#F4EFE6', align: 'center', lineHeight: 1.16 }),
        shape('rule', 'line', 585, 630, 120, 4, '#D9B26F', { opacity: 0.8 }),
        text('sub', '动画、游戏、书籍、音乐，按真实投票排名', 105, 670, 1080, { fontFamily: ZH, fontSize: 46, color: '#B7AFA0', align: 'center' }),
        device('phone', ids['awards']!, 'phone', (1290 - w) / 2, y, w, { color: '#1C1B22', screenDisplay: 'rounded', depth: 0.3 }, { shadow: shadow(60, 140, 'rgba(0,0,0,0.65)') }),
      ])
    },
  },
  {
    slug: '03-gradient',
    title: 'Gradient — social post',
    titleZh: '渐变 — 社交媒体帖子',
    styles: ['bold', 'playful'],
    prompt: 'Create a 1080×1350 social post from schedule-timeline.png and schedule-list.png: vivid orange → pink → violet gradient, a big white headline, two phones at different heights. Screens unchanged.',
    promptZh: '用 schedule-timeline.png 和 schedule-list.png 做一张 1080×1350 的社交媒体帖子：鲜艳的橙→粉→紫渐变、白色大标题、两台高低错落的手机。屏幕不改动。',
    pages: [{ name: '帖子', width: 1080, height: 1350 }],
    assets: [['timeline', 'fanji/schedule-timeline.png'], ['list', 'fanji/schedule-list.png']],
    visualSystem: {
      direction: 'preset', styles: ['bold', 'playful'], name: '日落渐变', status: 'confirmed', confirmation: 'User: "vivid orange → pink → violet gradient"',
      palette: { background: '#FF4F7B', text: '#FFFFFF', accent: '#FFE066' },
      typography: { heading: { fontFamily: ZH, fontWeight: 800 }, body: { fontFamily: ZH, fontWeight: 500 } },
      background: { fill: linear(150, ['#FF8A3D', 0], ['#FF4F7B', 0.5], ['#7B3FF2', 1]) },
      device: { frame: 'phone', color: '#1E1B2E', screenDisplay: 'preserve' }, decoration: { density: 'medium', shapes: ['ellipse', 'spark'] },
      rules: ['渐变上只用白字', '黄色只点缀一处'],
    },
    build: (ids, [p]) => {
      const w = 400
      const h = ph(w)
      return onPage(p!, [
        { op: 'set_background', background: { type: 'gradient', gradient: linear(150, ['#FF8A3D', 0], ['#FF4F7B', 0.5], ['#7B3FF2', 1]) } },
        shape('glow1', 'ellipse', -260, 700, 900, 900, radial(0.5, 0.5, ['rgba(255,224,102,0.5)', 0], ['rgba(255,224,102,0)', 1])),
        shape('glow2', 'ellipse', 560, -260, 800, 800, radial(0.5, 0.5, ['rgba(255,255,255,0.35)', 0], ['rgba(255,255,255,0)', 1])),
        shape('spark', 'spark', 950, 96, 64, 64, '#FFE066'),
        text('headline', '今晚更新什么，\n打开就知道', 70, 60, 940, { fontFamily: ZH, fontSize: 88, fontWeight: 800, color: '#FFFFFF', lineHeight: 1.14 }),
        text('sub', '每日放送时间轴，精确到分钟', 72, 290, 900, { fontFamily: ZH, fontSize: 38, fontWeight: 500, color: 'rgba(255,255,255,0.88)' }),
        device('left', ids['timeline']!, 'phone', 90, 1350 - h - 24, w, { color: '#1E1B2E' }, { shadow: shadow(30, 50, 'rgba(60,0,60,0.35)') }),
        device('right', ids['list']!, 'phone', 590, 1350 - h - 90, w, { color: '#1E1B2E' }, { shadow: shadow(30, 50, 'rgba(60,0,60,0.35)') }),
      ])
    },
  },
  {
    slug: '04-editorial',
    title: 'Editorial — news feature',
    titleZh: '编辑排版 — 资讯功能图',
    styles: ['editorial'],
    prompt: 'Design a magazine-style 1080×1350 image for the news tab using news.png: paper background, large serif headline in a column, issue number and rules, the screenshot as an original rectangle in a thin frame. No rounding, keep every pixel.',
    promptZh: '用 news.png 为资讯页设计一张杂志风格的 1080×1350 图片：纸张底色、分栏的大号衬线标题、期号与分隔线，截图用细边框的原始矩形呈现。不做圆角，保留每个像素。',
    pages: [{ name: '资讯', width: 1080, height: 1350 }],
    assets: [['news', 'fanji/news.png']],
    visualSystem: {
      direction: 'preset', styles: ['editorial'], name: '纸与墨', status: 'confirmed', confirmation: 'User: "magazine-style … original rectangle … No rounding"',
      palette: { background: '#FAF7F0', text: '#1E1B16', mutedText: '#7A7265', accent: '#C2410C' },
      typography: { heading: { fontFamily: SERIF_ZH, fontWeight: 700 }, body: { fontFamily: ZH, fontWeight: 400 } },
      device: { frame: 'thin', color: '#1E1B16', screenDisplay: 'rectangle' }, decoration: { density: 'low', shapes: ['line'] },
      layout: { textPosition: 'left' }, rules: ['只用期号与分隔线作装饰'],
    },
    build: (ids, [p]) => {
      const w = 460
      const h = ph(w, 'rectangle', 'thin')
      return onPage(p!, [
        { op: 'set_background', background: { type: 'solid', color: '#FAF7F0' } },
        text('issue', 'No. 03 — 资讯', 72, 82, 440, { fontFamily: ZH, fontSize: 24, fontWeight: 700, color: '#C2410C', letterSpacing: 6 }),
        shape('rule-top', 'line', 72, 128, 936, 3, '#1E1B16'),
        text('headline', '官宣、PV、\n制作阵容，\n每天一屏\n读完。', 72, 176, 470, { fontFamily: SERIF_ZH, fontSize: 80, fontWeight: 700, color: '#1E1B16', lineHeight: 1.12 }),
        shape('rule-mid', 'line', 72, 660, 120, 4, '#C2410C'),
        text('body', '官方预告、播出与制作动态按时间汇总，每条资讯都标出关联作品，点一下就能跳到番剧页。', 72, 700, 410, { fontFamily: ZH, fontSize: 30, color: '#4A443A', lineHeight: 1.6 }),
        text('caption', '图 1 — 资讯页，截图原尺寸比例、未裁切、未重绘。', 72, 1180, 430, { fontFamily: SERIF_ZH, fontSize: 22, color: '#7A7265', lineHeight: 1.5 }),
        device('phone', ids['news']!, 'thin', 1008 - w, (1350 - h) / 2 + 10, w, { color: '#1E1B16', screenDisplay: 'rectangle' }, { shadow: shadow(18, 30, 'rgba(30,27,22,0.18)') }),
      ])
    },
  },
  {
    slug: '05-bento',
    title: 'Bento — feature overview banner',
    titleZh: 'Bento 便当格 — 功能概览横幅',
    styles: ['minimal', 'tech'],
    prompt: 'Build a 1920×1080 bento-grid banner: season-index.png and for-you.png as two tall phone tiles, a dark headline tile and two number tiles taken from the screenshots (1043 shows in 2025, 8388 award votes). Clean warm greys with the app\'s orange.',
    promptZh: '做一张 1920×1080 的 Bento 网格横幅：season-index.png 和 for-you.png 各占一个竖长的手机格，再加一个深色标题格和两个数字格（取自截图：2025 年 1043 部新番、年鉴 8388 份投票）。干净的暖灰配 App 的橙色。',
    pages: [{ name: 'Bento', width: 1920, height: 1080 }],
    assets: [['season', 'fanji/season-index.png'], ['foryou', 'fanji/for-you.png']],
    visualSystem: {
      direction: 'preset', styles: ['minimal', 'tech'], name: '暖灰便当格', status: 'confirmed', confirmation: 'User: "bento-grid … warm greys with the app\'s orange"',
      palette: { background: '#ECE9E4', surface: '#FFFFFF', text: '#1A1A1A', mutedText: '#7A756C', accent: ORANGE },
      typography: { heading: { fontFamily: ZH, fontWeight: 700 }, body: { fontFamily: ZH, fontWeight: 500 }, accent: { fontFamily: SANS, fontWeight: 800 } },
      device: { frame: 'phone', color: '#2A2A2E', screenDisplay: 'preserve' }, decoration: { density: 'low', shapes: ['rect'] },
      rules: ['所有格子圆角 36、间距 24', '数字使用强调色'],
    },
    build: (ids, [p]) => {
      const m = 48
      const g = 24
      const colA = 560
      const colC = 560
      const colB = 1920 - 2 * m - colA - colC - 2 * g
      const xA = m
      const xB = xA + colA + g
      const xC = xB + colB + g
      const fullH = 1080 - 2 * m
      const pw = 380
      const phH = ph(pw)
      const rowH = (fullH - 2 * g) / 3
      const half = (colB - g) / 2
      return onPage(p!, [
        { op: 'set_background', background: { type: 'solid', color: '#ECE9E4' } },
        shape('tile-a', 'rect', xA, m, colA, fullH, linear(170, ['#FFF3EA', 0], ['#FFE1CC', 1]), { cornerRadius: 36 }),
        text('label-a', '新番索引 · 按年 / 季 / 月', xA + 44, m + 40, colA - 88, { fontFamily: ZH, fontSize: 28, fontWeight: 700, color: '#B4441A' }),
        device('phone-a', ids['season']!, 'phone', xA + (colA - pw) / 2, m + fullH - phH - 36, pw, { color: '#2A2A2E' }, { shadow: shadow(20, 36, 'rgba(120,50,10,0.22)') }),
        shape('tile-b1', 'rect', xB, m, colB, rowH, '#1A1A1A', { cornerRadius: 36 }),
        text('headline', '把追番这件事，\n做得更细一点。', xB + 48, m + 52, colB - 96, { fontFamily: ZH, fontSize: 52, fontWeight: 700, color: '#FFFFFF', lineHeight: 1.25 }),
        shape('tile-b2', 'rect', xB, m + rowH + g, half, rowH, '#D9480F', { cornerRadius: 36 }),
        text('stat-b2', '1043', xB + 40, m + rowH + g + 42, half - 80, { fontSize: 96, fontWeight: 800, color: '#FFFFFF', letterSpacing: -2 }),
        text('label-b2', '部 2025 年新番', xB + 42, m + rowH + g + 170, half - 80, { fontFamily: ZH, fontSize: 26, fontWeight: 600, color: 'rgba(255,255,255,0.9)' }),
        shape('tile-b3', 'rect', xB + half + g, m + rowH + g, half, rowH, '#FFFFFF', { cornerRadius: 36 }),
        text('stat-b3', '8388', xB + half + g + 40, m + rowH + g + 42, half - 80, { fontSize: 96, fontWeight: 800, color: '#1A1A1A', letterSpacing: -2 }),
        text('label-b3', '份年鉴有效投票', xB + half + g + 42, m + rowH + g + 170, half - 80, { fontFamily: ZH, fontSize: 26, fontWeight: 600, color: '#7A756C' }),
        shape('tile-b4', 'rect', xB, m + 2 * (rowH + g), colB, rowH, '#FFFFFF', { cornerRadius: 36 }),
        text('b4-title', '每日放送 · 角色生日 · 年鉴', xB + 48, m + 2 * (rowH + g) + 56, colB - 96, { fontFamily: ZH, fontSize: 40, fontWeight: 700, color: '#1A1A1A' }),
        text('b4-sub', '从发现新番到记录看过的每一部，都在一个 App 里。', xB + 48, m + 2 * (rowH + g) + 128, colB - 96, { fontFamily: ZH, fontSize: 28, color: '#7A756C' }),
        shape('tile-c', 'rect', xC, m, colC, fullH, linear(170, ['#2B2A33', 0], ['#17161C', 1]), { cornerRadius: 36 }),
        text('label-c', '猜你喜欢 · 推荐理由', xC + 44, m + 40, colC - 88, { fontFamily: ZH, fontSize: 28, fontWeight: 700, color: '#FFB48A' }),
        device('phone-c', ids['foryou']!, 'phone', xC + (colC - pw) / 2, m + fullH - phH - 36, pw, { color: '#0E0E10' }, { shadow: shadow(20, 36, 'rgba(0,0,0,0.45)') }),
      ])
    },
  },
  {
    slug: '06-playful',
    title: 'Playful — story format',
    titleZh: '活力创意 — 竖版快拍',
    styles: ['playful'],
    prompt: 'Make a fun 1080×1920 story from character.png: candy colors, bubbly shapes and stars, one highlighted phrase and a sticker. Tilt the phone a little for a playful look; real rounded screen corners are fine.',
    promptZh: '用 character.png 做一张有趣的 1080×1920 竖版快拍：糖果色、圆润形状和星星、一个高亮短语加一枚贴纸。手机可以稍微倾斜显得更活泼；屏幕可以用真实圆角。',
    pages: [{ name: '快拍', width: 1080, height: 1920 }],
    assets: [['character', 'fanji/character.png']],
    grants: [
      { asset: 'character', effect: 'rotation', authorization: 'User: "Tilt the phone a little for a playful look"' },
      { asset: 'character', effect: 'cornerRadius', authorization: 'User: "real rounded screen corners are fine"' },
    ],
    visualSystem: {
      direction: 'preset', styles: ['playful'], name: '糖果派对', status: 'confirmed', confirmation: 'User: "fun … candy colors, bubbly shapes and stars"',
      palette: { background: '#EAF4FF', text: '#1B1F3B', accent: '#FF5C8A', accent2: '#3BC9DB', highlight: '#FFE066' },
      typography: { heading: { fontFamily: ZH, fontWeight: 900 }, body: { fontFamily: ZH, fontWeight: 600 } },
      device: { frame: 'phone', color: '#FFFFFF', screenDisplay: 'rounded' }, decoration: { density: 'high', shapes: ['blob', 'star', 'spark', 'pill'] },
      rules: ['每页最多一个高亮短语', '装饰不碰屏幕'],
    },
    build: (ids, [p]) => {
      const w = 600
      return onPage(p!, [
        { op: 'set_background', background: { type: 'solid', color: '#EAF4FF' } },
        shape('blob1', 'blob', -240, 760, 760, 760, '#FFD6E5'),
        shape('blob2', 'blob', 620, 1220, 640, 640, '#B8F0F5'),
        shape('blob3', 'blob', 760, 520, 380, 380, '#FFE066', { opacity: 0.9 }),
        shape('star1', 'star', 80, 640, 96, 96, '#FF5C8A'),
        shape('star2', 'star', 910, 1750, 72, 72, '#3BC9DB'),
        shape('spark', 'spark', 940, 400, 80, 80, '#FF5C8A'),
        text('headline', '角色生日，\n一个都不错过', 80, 120, 940, { fontFamily: ZH, fontSize: 116, fontWeight: 900, color: '#1B1F3B', lineHeight: 1.18 },
          { highlights: [{ text: '一个都不错过', backgroundColor: '#FFE066', paddingX: 12, cornerRadius: 16 }] }),
        text('sub', '收藏角色，生日当天提醒你', 84, 430, 860, { fontFamily: ZH, fontSize: 44, fontWeight: 600, color: '#4A4F75' }),
        device('phone', ids['character']!, 'phone', 200, 540, w, { color: '#FFFFFF', screenDisplay: 'rounded' }, { rotation: -6, shadow: shadow(30, 60, 'rgba(40,40,120,0.25)') }),
        text('sticker', '今日生日 ✦', 800, 780, 250, { fontFamily: ZH, fontSize: 40, fontWeight: 800, color: '#FFFFFF', align: 'center' }, { rotation: -8, box: { fill: '#FF5C8A', padding: 22, cornerRadius: 40 } }),
      ])
    },
  },
  {
    slug: '07-app-store-collection',
    title: 'App Store Collection — 5-page series',
    titleZh: '应用商店套图 — 5 页系列',
    styles: ['minimal', 'soft'],
    prompt: '为番迹做一套 5 张 1290×2796 的中文应用商店截图：discover、schedule-timeline、for-you、awards-2025、series。统一视觉系统：暖白与深夜色交替、思源黑体、页码、同样大小和位置的手机、App 的橙色做强调。截图保持原样。',
    promptZh: '为番迹做一套 5 张 1290×2796 的中文应用商店截图：discover、schedule-timeline、for-you、awards-2025、series。统一视觉系统：暖白与深夜色交替、思源黑体、页码、同样大小和位置的手机、App 的橙色做强调。截图保持原样。',
    pages: [1, 2, 3, 4, 5].map((n) => ({ name: `0${n}`, width: 1290, height: 2796 })),
    assets: [['discover', 'fanji/discover.png'], ['timeline', 'fanji/schedule-timeline.png'], ['foryou', 'fanji/for-you.png'], ['awards', 'fanji/awards-2025.png'], ['series', 'fanji/series.png']],
    visualSystem: {
      direction: 'preset', styles: ['minimal', 'soft'], name: '暖白与夜色', status: 'confirmed', confirmation: '用户：“统一视觉系统：暖白与深夜色交替”',
      palette: { background: '#FFF4EB', backgroundAlt: '#1E1B2E', text: '#1A1A1A', textOnAlt: '#FFF4EB', accent: ORANGE, accentOnAlt: '#FFB48A' },
      typography: { heading: { fontFamily: ZH, fontWeight: 700 }, body: { fontFamily: ZH, fontWeight: 400 } },
      device: { frame: 'phone', color: '#2A2A2E', screenDisplay: 'preserve' }, decoration: { density: 'low', shapes: ['ellipse'] },
      layout: { marginRatio: 0.08, textPosition: 'top' }, rules: ['页码 0X / 05 位于左上', '手机大小与位置每页一致', '浅色与深色背景交替'],
    },
    build: (ids, pages) => {
      const copy: [string, string, string, boolean][] = [
        ['discover', '追番的一切，\n从这里开始', '排行、频道、角色生日，首页一站直达', false],
        ['timeline', '几点更新，\n时间轴告诉你', '每日放送精确到分钟，刚播完也一目了然', true],
        ['foryou', '猜你喜欢，\n还说明理由', '基于追番、评分与偏好，每条推荐都有依据', false],
        ['awards', '一年好番，\n年鉴里都有', '按真实投票排出年度 Top 作品', true],
        ['series', '系列太多？\n顺序帮你排好', '前传、续集、番外，一条线看懂', false],
      ]
      const w = 880
      const y = 2796 - ph(w) - 110
      return copy.flatMap(([asset, head, sub, dark], index) => onPage(pages[index]!, [
        { op: 'set_background', background: { type: 'solid', color: dark ? '#1E1B2E' : '#FFF4EB' } },
        shape('halo', 'ellipse', 45, y + 260, 1200, 1200, radial(0.5, 0.5, [dark ? 'rgba(255,106,43,0.22)' : 'rgba(255,106,43,0.12)', 0], ['rgba(0,0,0,0)', 1])),
        text('page', `0${index + 1} / 05`, 104, 190, 400, { fontFamily: ZH, fontSize: 34, fontWeight: 700, color: dark ? '#FFB48A' : '#C2410C', letterSpacing: 4 }),
        text('headline', head, 104, 256, 1082, { fontFamily: ZH, fontSize: 124, fontWeight: 700, color: dark ? '#FFF4EB' : '#1A1A1A', lineHeight: 1.18 }),
        text('sub', sub, 104, 596, 1082, { fontFamily: ZH, fontSize: 48, color: dark ? 'rgba(255,244,235,0.75)' : '#77736B' }),
        device('phone', ids[asset]!, 'phone', (1290 - w) / 2, y, w, { color: '#2A2A2E' }, { shadow: shadow(40, 90, dark ? 'rgba(0,0,0,0.45)' : 'rgba(80,40,10,0.18)') }),
      ]))
    },
  },
  {
    slug: '08-feature-launch',
    title: 'Feature Launch — annotated banner with a 1:1 magnifier',
    titleZh: '新功能发布 — 带标注与 1:1 放大镜的横幅',
    styles: ['tech', 'bold'],
    prompt: 'Make a 1920×1080 launch banner for the series view (series.png): dark night background with a subtle grid and orange glow, a "新功能" badge, headline on the left, the phone in the middle with callouts beside it, and a magnifier that shows one card of the screenshot at its original 1:1 pixels — cropping that one card for the magnifier is fine.',
    promptZh: '为关联系列页（series.png）做一张 1920×1080 发布横幅：深夜背景加细网格和橙色光晕、“新功能”徽章、左侧标题、中间手机、旁边加功能标注，再用一个放大镜以 1:1 原始像素展示截图里的一张卡片——为放大镜裁切这一张卡片可以。',
    pages: [{ name: '发布', width: 1920, height: 1080 }],
    assets: [['series', 'fanji/series.png']],
    grants: [{ asset: 'series', effect: 'crop', authorization: 'User: "cropping that one card for the magnifier is fine"' }],
    visualSystem: {
      direction: 'preset', styles: ['tech', 'bold'], name: '夜间发布', status: 'confirmed', confirmation: 'User: "dark night background with a subtle grid and orange glow"',
      palette: { background: '#0D0F1A', text: '#FFFFFF', mutedText: '#A9AEC6', accent: ORANGE },
      typography: { heading: { fontFamily: ZH, fontWeight: 800 }, body: { fontFamily: ZH, fontWeight: 500 } },
      background: { fill: linear(135, ['#0D0F1A', 0], ['#1D1633', 1]), pattern: { kind: 'grid', color: 'rgba(169,174,198,0.06)', size: 64 } },
      device: { frame: 'phone', color: '#2A2C3A', screenDisplay: 'preserve' }, decoration: { density: 'medium', shapes: ['ellipse', 'line'] },
      rules: ['标注线只画在屏幕外', '放大镜显示 1:1 原始像素'],
    },
    build: (ids, [p]) => {
      const pw = 420
      const pH = ph(pw)
      const px0 = 640
      const py0 = (1080 - pH) / 2
      const g = deviceGeometry('phone', pw, ASPECT)
      const s = g.screen.width / 1320
      const sy = (srcY: number) => py0 + g.screen.y + srcY * s
      const right = px0 + pw
      // Magnifier: one card of the screenshot at native 1:1 pixels (crop granted).
      const crop = { x: 380 / 1320, y: 1480 / 2848, width: 640 / 1320, height: 250 / 2848 }
      return onPage(p!, [
        { op: 'set_background', background: { type: 'gradient', gradient: linear(135, ['#0D0F1A', 0], ['#1D1633', 1]), pattern: { kind: 'grid', color: 'rgba(169,174,198,0.06)', size: 64 } } },
        shape('glow', 'ellipse', 420, -80, 980, 980, radial(0.5, 0.5, ['rgba(255,106,43,0.42)', 0], ['rgba(255,106,43,0)', 1])),
        text('badge', '新功能', 110, 250, 150, { fontFamily: ZH, fontSize: 28, fontWeight: 800, color: '#FFFFFF', align: 'center', letterSpacing: 4 }, { box: { fill: ORANGE, padding: 14, cornerRadius: 30 } }),
        text('headline', '关联系列，\n一条线看懂', 110, 340, 540, { fontFamily: ZH, fontSize: 88, fontWeight: 800, color: '#FFFFFF', lineHeight: 1.16 }),
        text('sub', '前传、续集、番外与剧场版自动归到同一条时间线上，按推荐或时间顺序浏览。', 112, 580, 500, { fontFamily: ZH, fontSize: 30, color: '#A9AEC6', lineHeight: 1.6 }),
        device('phone', ids['series']!, 'phone', px0, py0, pw, { color: '#2A2C3A' }, { shadow: shadow(30, 50, 'rgba(0,0,0,0.5)') }),
        shape('c1-line', 'line', right + 20, sy(900) - 2, 140, 4, ORANGE),
        shape('c1-dot', 'ellipse', right + 152, sy(900) - 10, 20, 20, ORANGE),
        text('c1', '三种视图：推荐 / 时间 / 全部作品', right + 190, sy(900) - 22, 560, { fontFamily: ZH, fontSize: 30, fontWeight: 600, color: '#FFFFFF' }),
        shape('c2-line', 'line', right + 20, sy(1560) - 2, 140, 4, ORANGE),
        shape('c2-dot', 'ellipse', right + 152, sy(1560) - 10, 20, 20, ORANGE),
        text('c2', '前传、续集、番外自动标注', right + 190, sy(1560) - 22, 560, { fontFamily: ZH, fontSize: 30, fontWeight: 600, color: '#FFFFFF' }),
        shape('mag-frame', 'rect', right + 40, 680, 700, 350, 'rgba(255,255,255,0.06)', { cornerRadius: 28, stroke: { width: 2, color: 'rgba(255,180,138,0.6)' } }),
        text('mag-label', '放大镜 · 截图原始像素 1:1', right + 70, 700, 640, { fontFamily: ZH, fontSize: 24, fontWeight: 700, color: '#FFB48A', letterSpacing: 2 }),
        image('magnifier', ids['series']!, right + 70, 756, 640, { crop }),
      ])
    },
  },
]

/** 1:1 proof: a screenshot placed at native size on integer coordinates, so export pixels must equal the source exactly. */
const proof: Case = {
  slug: 'proof-1to1',
  title: '1:1 placement proof',
  titleZh: '1:1 像素证明',
  styles: ['minimal'],
  prompt: 'Place discover.png at its native size (1320×2848) on a 1500×3060 canvas with a caption: no frame, no rounding, no scaling.',
  promptZh: '把 discover.png 以原始尺寸（1320×2848）放在 1500×3060 画布上并加说明：不加边框、不做圆角、不缩放。',
  pages: [{ name: 'Proof', width: 1500, height: 3060 }],
  assets: [['discover', 'fanji/discover.png']],
  visualSystem: { direction: 'auto', styles: ['minimal'], status: 'confirmed', confirmation: 'Proof fixture', palette: { background: '#ECE9E4', text: '#1A1A1A' } },
  build: (ids, [p]) => onPage(p!, [
    { op: 'set_background', background: { type: 'solid', color: '#ECE9E4' } },
    text('title', '原始尺寸 · 整数坐标 · 无变换  /  native size · integer position · no transform', 90, 60, 1320, { fontFamily: ZH, fontSize: 36, fontWeight: 700, color: '#1A1A1A' }),
    image('shot', ids['discover']!, 90, 150, 1320),
  ]),
}

/** Social preview (GitHub "Social preview" image, 1280×640), built by the engine itself. */
const social: Case = {
  slug: 'social-preview',
  title: 'Social preview',
  titleZh: '社交预览图',
  styles: ['minimal', 'tech'],
  prompt: 'A 1280×640 GitHub social preview: the tagline on the left, three real screenshots in phones on the right.',
  promptZh: '1280×640 的 GitHub 社交预览图：左侧标语，右侧三台手机展示真实截图。',
  pages: [{ name: 'Social', width: 1280, height: 640 }],
  assets: [['a', 'fanji/discover.png'], ['b', 'fanji/schedule-timeline.png'], ['c', 'fanji/awards-2025.png']],
  visualSystem: { direction: 'auto', styles: ['minimal', 'tech'], status: 'confirmed', confirmation: 'Maintainer request', palette: { background: '#0F1020', text: '#FFFFFF', accent: ORANGE } },
  build: (ids, [p]) => {
    const w = 200
    const h = ph(w)
    return onPage(p!, [
      { op: 'set_background', background: { type: 'gradient', gradient: linear(135, ['#0F1020', 0], ['#2A1740', 1]), pattern: { kind: 'grid', color: 'rgba(255,255,255,0.05)', size: 48 } } },
      shape('glow', 'ellipse', 560, -160, 800, 800, radial(0.5, 0.5, ['rgba(255,106,43,0.35)', 0], ['rgba(255,106,43,0)', 1])),
      text('name', 'ShotLuma Design', 64, 150, 560, { fontSize: 30, fontWeight: 700, color: '#FFB48A', letterSpacing: 2 }),
      text('tagline', 'Your AI designs.\nYour screenshots\nstay real.', 64, 200, 560, { fontFamily: DISPLAY, fontSize: 64, fontWeight: 700, color: '#FFFFFF', lineHeight: 1.08, letterSpacing: -1 }),
      text('sub', 'MCP design engine · local · editable · no AI redrawing', 66, 450, 560, { fontSize: 22, color: '#B9BDD6' }),
      device('p1', ids['a']!, 'phone', 600, 130, w, { color: '#2A2C3A' }, { shadow: shadow(10, 12, 'rgba(0,0,0,0.45)') }),
      device('p2', ids['b']!, 'phone', 600 + w + 24, 70, w, { color: '#2A2C3A' }, { shadow: shadow(10, 12, 'rgba(0,0,0,0.45)') }),
      device('p3', ids['c']!, 'phone', 600 + 2 * (w + 24), 130, w, { color: '#2A2C3A' }, { shadow: shadow(10, 12, 'rgba(0,0,0,0.45)') }),
    ])
  },
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

const sha256 = (data: Buffer) => crypto.createHash('sha256').update(data).digest('hex')
const only = process.argv.slice(2)

type Summary = { slug: string; title: string; titleZh: string; styles: string[]; pages: number; size: string; media: string; verification: Json }
const summaries: Summary[] = []
fs.mkdirSync(media, { recursive: true })

for (const item of [...cases, proof, social]) {
  if (only.length > 0 && !only.includes(item.slug)) continue
  const caseDir = path.join(here, item.slug)
  const projectDir = path.join(caseDir, 'project')
  const exportDir = path.join(caseDir, 'export')
  fs.rmSync(projectDir, { recursive: true, force: true })
  fs.rmSync(exportDir, { recursive: true, force: true })
  fs.mkdirSync(caseDir, { recursive: true })

  const created = await call('create_project', { name: item.title, directory: projectDir, pages: item.pages })
  const pageIds = (created['pages'] as Json[]).map((page) => page['id'] as string)
  const imported = await call('import_assets', { project: projectDir, assets: item.assets.map(([, file]) => ({ path: src(file), purpose: 'screenshot' })) })
  const ids = Object.fromEntries(item.assets.map(([key], index) => [key, imported['assets'][index].id as string]))
  const grants = (item.grants ?? []).map((grant) => ({ op: 'set_asset_protection', assetId: ids[grant.asset], grant: { effect: grant.effect, authorization: grant.authorization } }))
  await call('apply_operations', { project: projectDir, operations: [{ op: 'set_visual_system', visualSystem: item.visualSystem }, ...grants] })
  await call('apply_operations', { project: projectDir, operations: item.build(ids, pageIds) })

  const preview = await call('render_preview', { project: projectDir })
  const validation = await call('validate_design', { project: projectDir })
  const exported = await call('export_design', { project: projectDir, outputDir: exportDir, formats: ['png'] })
  const pngs = (exported['files'] as Json[]).filter((file) => file['format'] === 'png')

  // Byte check of the copied sources (import never re-encodes).
  const sourceBytes = item.assets.map(([key, file]) => {
    const original = fs.readFileSync(src(file))
    const asset = (imported['assets'] as Json[]).find((entry) => entry['id'] === ids[key])!
    const copy = fs.readFileSync(path.join(projectDir, asset['file']))
    return { file, assetId: ids[key], bytes: original.length, sha256: sha256(original), projectCopyIdentical: original.equals(copy) }
  })
  const fidelity = Object.entries(exported['checks']['fidelity'] as Record<string, Json[]>).flatMap(([pageId, reports]) => reports.map((report) => ({
    pageId,
    layerId: report['layerId'],
    assetId: report['assetId'],
    occlusion: report['occlusion'],
    source: report['source'],
  })))
  const layers = (preview['previews'] as Json[]).flatMap((page) => (page['layers'] as Json[]).filter((layer) => layer['asset']).map((layer) => ({
    pageId: page['pageId'],
    layerId: layer['id'],
    displayScale: layer['asset']['displayScale'],
    screenDisplay: layer['asset']['screenDisplay'] ?? 'image',
    screenCornerRadius: layer['asset']['screenCornerRadius'] ?? 0,
    rotation: layer['rotation'],
  })))
  const verification = {
    engine: (await call('get_server_info', {}))['version'],
    platform: `${process.platform} ${process.arch}`,
    generatedAt: new Date().toISOString(),
    sources: sourceBytes,
    grants: item.grants ?? [],
    placements: layers,
    fidelity,
    validation: validation['summary'],
    exportReady: validation['exportReady'],
    exports: pngs.map((file) => ({ file: path.basename(file['path']), width: file['width'], height: file['height'], sha256: sha256(fs.readFileSync(file['path'])) })),
    notes: [
      'sources: the project assets are byte-identical copies of the source files (SHA-256 recorded).',
      'fidelity.occlusion: every fully opaque pixel of the isolated screenshot render is identical in the final image, i.e. nothing was painted over it.',
      'fidelity.source "exact": 1:1 placement, exported pixels equal the decoded source file. "resampled": uniform scaling, compared with a Lanczos resample by PSNR. "skipped" (device screens): sub-pixel frame placement, covered by the occlusion check only.',
      'Scaled or rounded screens are resampled and may have corner pixels cut ("rounded"); they are not claimed to be pixel-identical to the source.',
      'Export SHA-256 values depend on the platform fonts and Chromium build used.',
    ],
  }
  fs.writeFileSync(path.join(caseDir, 'verification.json'), `${JSON.stringify(verification, null, 2)}\n`)
  fs.writeFileSync(path.join(caseDir, 'prompt.md'), `# ${item.title}\n\n${item.titleZh}\n\nStyles: ${item.styles.join(' + ')} · ${item.pages.length} page(s), ${item.pages[0]!.width}×${item.pages[0]!.height}\n\n## Prompt\n\n> ${item.prompt}\n\n> ${item.promptZh}\n\n## Sources\n\n${item.assets.map(([, file]) => `- \`${file}\``).join('\n')}\n\n${item.assets.some(([, file]) => file.startsWith('fanji/')) ? '番迹 screenshots: used for the README images only, not included in the repository.' : ''}\n\n## Reproduce\n\n\`\`\`bash\nnpm run gallery -- ${item.slug}\n\`\`\`\n\nThe build writes the editable project to \`project/\` (git-ignored); open it with any MCP client (\`open_project\`), edit, and \`export_design\`. Design decisions were written by an AI assistant and replayed by [\`build.ts\`](../build.ts); see [verification.json](verification.json) for the protection checks.\n`)

  // Compressed display media.
  const files = pngs.map((file) => file['path'] as string)
  const mediaName = `${item.slug}.jpg`
  if (files.length === 1) {
    await sharp(files[0]!).resize({ width: 1200, height: 1200, fit: 'inside' }).flatten({ background: '#ffffff' }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(media, mediaName))
  } else {
    const height = 1100
    const tiles = await Promise.all(files.map((file) => sharp(file).resize({ height }).png().toBuffer({ resolveWithObject: true })))
    const gap = 30
    const width = tiles.reduce((sum, tile) => sum + tile.info.width, 0) + gap * (tiles.length + 1)
    let x = gap
    const composites = tiles.map((tile) => { const entry = { input: tile.data, left: x, top: gap }; x += tile.info.width + gap; return entry })
    await sharp({ create: { width, height: height + 2 * gap, channels: 3, background: '#E7E3DA' } }).composite(composites).png().toBuffer().then((buffer) => sharp(buffer).resize({ width: 1800 }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(media, mediaName)))
  }
  summaries.push({ slug: item.slug, title: item.title, titleZh: item.titleZh, styles: item.styles, pages: item.pages.length, size: `${item.pages[0]!.width}×${item.pages[0]!.height}`, media: mediaName, verification })
  const occlusion = fidelity.every((entry) => entry.occlusion.pass)
  console.log(`${item.slug}: ${pngs.length} PNG, validation ${JSON.stringify(validation['summary'])}, occlusion ${occlusion ? 'pass' : 'FAIL'}`, (validation['issues'] as Json[]).filter((issue) => issue['severity'] !== 'info').map((issue) => `${issue['code']}:${issue['layerId'] ?? ''}`).join(' '))
}

// Merge with an existing summary so partial runs (`npm run gallery -- <slug>`) keep the rest.
const summaryFile = path.join(here, 'summary.json')
const previous = fs.existsSync(summaryFile) ? JSON.parse(fs.readFileSync(summaryFile, 'utf8')) as Json[] : []
const fresh = summaries.map(({ verification, ...rest }) => ({
  ...rest,
  exportReady: verification['exportReady'],
  protectedLayers: (verification['fidelity'] as Json[]).length,
  occlusionPass: (verification['fidelity'] as Json[]).every((entry) => entry.occlusion.pass),
  sourceModes: [...new Set((verification['fidelity'] as Json[]).map((entry) => entry.source.mode))],
  grants: (verification['grants'] as Json[]).map((grant) => grant['effect']),
}))
const merged = [...previous.filter((entry) => !fresh.some((item) => item.slug === entry['slug'])), ...fresh].sort((a, b) => String(a['slug']).localeCompare(String(b['slug'])))
fs.writeFileSync(summaryFile, `${JSON.stringify(merged, null, 2)}\n`)

// ---------------------------------------------------------------------------
// Gallery README (generated from summary.json + verification.json, so it never drifts)
// ---------------------------------------------------------------------------

{
  const rows = merged.filter((entry) => !['social-preview'].includes(String(entry['slug'])))
  const fmt = (n: number) => n.toLocaleString('en-US')
  const zoomFile = path.join(here, 'zoom-compare.json')
  const zoom = fs.existsSync(zoomFile) ? JSON.parse(fs.readFileSync(zoomFile, 'utf8')) as Json : undefined
  const lines: string[] = []
  lines.push('# Design gallery', '')
  lines.push('Every image here was rendered by the ShotLuma engine through its MCP tools, from **unmodified screenshots of the 番迹 app**. The design decisions (copy, palette, type, composition) were written by an AI assistant and are replayed by [`build.ts`](build.ts). No image model was used, and no screenshot was redrawn.', '')
  lines.push('> The 番迹 screenshots are used only to make these README images. They are **not** in the repository, and neither are the editable projects that contain copies of them. The README images rendered from them are not MIT-licensed. See [ASSET_LICENSES.md](../../ASSET_LICENSES.md#fanji-readme-images). To reproduce a case, use your own screenshots or the MIT demo screens in [`sources/demo/`](sources/demo/).', '')
  lines.push('## Cases', '')
  lines.push('| | Case | Style | Canvas | Screen display | Protection checks | Permissions |', '|---|---|---|---|---|---|---|')
  for (const entry of rows) {
    const slug = String(entry['slug'])
    const v = JSON.parse(fs.readFileSync(path.join(here, slug, 'verification.json'), 'utf8')) as Json
    const compared = (v['fidelity'] as Json[]).reduce((sum, item) => sum + item['occlusion']['comparedPixels'], 0)
    const mismatched = (v['fidelity'] as Json[]).reduce((sum, item) => sum + item['occlusion']['mismatchedPixels'], 0)
    const modes = [...new Set((v['placements'] as Json[]).map((p) => `${p['screenDisplay']} ×${p['displayScale']}`))].join(', ')
    const exact = (v['fidelity'] as Json[]).filter((item) => item['source']['mode'] === 'exact')
    const checks = `${(v['fidelity'] as Json[]).length} protected layer(s), ${fmt(mismatched)} of ${fmt(compared)} pixels covered${exact.length > 0 ? `; 1:1 source match: ${exact.map((item) => `${item['source']['mismatchedPixels']} differing`).join(', ')}` : ''}; sources byte-identical: ${(v['sources'] as Json[]).every((s) => s['projectCopyIdentical']) ? 'yes' : 'NO'}`
    const grants = (v['grants'] as Json[]).map((g) => `\`${g['effect']}\` — ${String(g['authorization']).replace(/\|/g, '/')}`).join('<br>') || '—'
    lines.push(`| <img src="../../docs/media/gallery/${entry['media']}" width="160"> | **[${entry['title']}](${slug}/prompt.md)**<br>${entry['titleZh']} | ${(entry['styles'] as string[]).join(' + ')} | ${entry['size']}${Number(entry['pages']) > 1 ? ` × ${entry['pages']}` : ''} | ${modes} | ${checks} | ${grants} |`)
  }
  lines.push('')
  lines.push('Each case folder contains `prompt.md` (the request, EN + 中文) and `verification.json` (source hashes, placements, protection results, export hashes). The maintainer rebuilds the images locally with `npm run gallery` from screenshots kept in the git-ignored `sources/fanji/` folder. The editable projects and full-size exports are written next to each case and are git-ignored too.', '')
  lines.push('## What the checks mean', '')
  lines.push('- **Sources byte-identical**: the project copy of every screenshot has the same bytes (SHA-256) as the source file.')
  lines.push('- **Pixels covered**: each screenshot is rendered alone with the same transforms and compared with the final image. Every fully opaque screenshot pixel must be identical, so nothing (text, shapes, other devices, shadows) is painted over it. "0 of N" means nothing was.')
  lines.push('- **1:1 source match**: only when a screenshot is placed at native size on integer coordinates (the proof case). The exported pixels are then compared with the decoded source file, and must be identical.')
  lines.push('- **Scaled screens** (×0.6 etc.) are resampled by the browser, the same as any image viewer, so they are *not* pixel-identical to the source, and ShotLuma does not claim they are. Text and UI are the screenshot\'s own, never redrawn. `rounded` screens additionally cut the corner pixels, and only with the user\'s `cornerRadius` permission.')
  lines.push('- **Permissions** are effects the user asked for in the prompt (tilt, real rounded corners, crop for the magnifier). They are recorded in the project with the quoted words. Without them the export is refused.', '')
  if (zoom) {
    lines.push('## Original vs. export', '', '<img src="../../docs/media/gallery/zoom-compare.jpg" width="100%">', '')
    lines.push(`The same ${zoom['region']['width']}×${zoom['region']['height']} region of \`discover.png\`: ① the source file, ② the 1:1 proof export (**${fmt(zoom['proof']['differingPixels'])} of ${fmt(zoom['proof']['comparedPixels'])} pixels differ**), ③ the App Store page, where the screen is shown at ×${zoom['scaled']['scale']} (enlarged with nearest-neighbour to show the real export pixels; PSNR ${zoom['scaled']['psnrVsLanczos']} dB against a Lanczos resample of the source — resampled, not redrawn).`, '')
  }
  lines.push('## Reproduce', '', '```bash', 'npm ci && npm run gallery              # all cases (builds the engine first)', 'npm run gallery -- 03-gradient        # one case', '```', '')
  lines.push('Fonts come from the operating system (the reference run used Windows 11: Noto Sans SC, Noto Serif SC, Segoe UI, Bahnschrift), so other systems may substitute fonts, and export hashes differ by platform. The protection results do not depend on fonts.', '')
  fs.writeFileSync(path.join(here, 'README.md'), `${lines.join('\n')}\n`)
}

// ---------------------------------------------------------------------------
// Figures built from the real exports
// ---------------------------------------------------------------------------

const exportOf = (slug: string, index = 0) => {
  const dir = path.join(here, slug, 'export')
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((file) => file.endsWith('.png')).sort().map((file) => path.join(dir, file))[index] : undefined
}
const rawOf = async (input: string | Buffer, region?: { left: number; top: number; width: number; height: number }) => {
  let pipeline = sharp(input)
  if (region) pipeline = pipeline.extract(region)
  const { data, info } = await pipeline.removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}
const svgLabel = (width: number, height: number, lines: [string, number, string][]) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${lines.map(([value, size, color], i) => `<text x="0" y="${i === 0 ? size * 1.2 : 30 * 1.2 + size * 1.7}" font-family="Microsoft YaHei, Noto Sans SC, Segoe UI, sans-serif" font-size="${size}" font-weight="${i === 0 ? 700 : 400}" fill="${color}">${value.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`).join('')}</svg>`)

const proofPng = exportOf('proof-1to1')
const seriesPng = exportOf('07-app-store-collection')
if (proofPng && seriesPng) {
  // Region of discover.png: the "today" row with posters, titles and ratings.
  const region = { left: 40, top: 1250, width: 880, height: 420 }
  const source = path.join(sources, 'fanji', 'discover.png')
  const original = await rawOf(source, region)
  const exact = await rawOf(proofPng, { ...region, left: region.left + 90, top: region.top + 150 })
  let differing = 0
  for (let i = 0; i < original.data.length; i += 3) {
    if (original.data[i] !== exact.data[i] || original.data[i + 1] !== exact.data[i + 1] || original.data[i + 2] !== exact.data[i + 2]) differing += 1
  }
  const inspected = await call('inspect_design', { project: path.join(here, '07-app-store-collection', 'project'), measure: false })
  const firstPage = (inspected['pages'] as Json[])[0]!
  const phone = (firstPage['layers'] as Json[]).find((layer) => layer['id'] === 'phone')!
  const shown = phone['asset']['displayed'] as { x: number; y: number; width: number }
  const scale = shown.width / 1320
  const scaledRegion = { left: Math.round(shown.x + region.left * scale), top: Math.round(shown.y + region.top * scale), width: Math.round(region.width * scale), height: Math.round(region.height * scale) }
  const scaledCrop = await sharp(seriesPng).extract(scaledRegion).png().toBuffer()
  const reference = await rawOf(await sharp(source).extract(region).resize(scaledRegion.width, scaledRegion.height, { kernel: 'lanczos3', fit: 'fill' }).png().toBuffer())
  const scaled = await rawOf(scaledCrop)
  let sq = 0
  for (let i = 0; i < scaled.data.length; i += 1) sq += (scaled.data[i]! - reference.data[i]!) ** 2
  const psnr = 10 * Math.log10((255 * 255) / Math.max(1e-9, sq / scaled.data.length))
  const panelW = region.width
  const panelH = region.height
  const labelH = 120
  const gap = 40
  const width = gap + 3 * (panelW + gap)
  const height = gap + labelH + panelH + gap
  const panels = [
    { image: await sharp(source).extract(region).png().toBuffer(), lines: [['① 原始截图 · Original screenshot', 30, '#1A1A1A'], ['discover.png, native pixels', 24, '#6B6B6B']] },
    { image: await sharp(proofPng).extract({ ...region, left: region.left + 90, top: region.top + 150 }).png().toBuffer(), lines: [['② 1:1 导出 · Exported at 1:1', 30, '#1A1A1A'], [`${differing} of ${region.width * region.height} pixels differ`, 24, differing === 0 ? '#15803D' : '#B91C1C']] },
    { image: await sharp(scaledCrop).resize(panelW, panelH, { kernel: 'nearest', fit: 'fill' }).png().toBuffer(), lines: [[`③ 缩放 ${Math.round(scale * 100)}% 导出 · Scaled export`, 30, '#1A1A1A'], [`resampled, not redrawn · PSNR ${psnr.toFixed(1)} dB vs Lanczos`, 24, '#6B6B6B']] },
  ] as { image: Buffer; lines: [string, number, string][] }[]
  await sharp({ create: { width, height, channels: 3, background: '#F4F2EE' } })
    .composite(panels.flatMap((panel, i) => [
      { input: svgLabel(panelW, labelH, panel.lines), left: gap + i * (panelW + gap), top: gap },
      { input: panel.image, left: gap + i * (panelW + gap), top: gap + labelH },
    ]))
    .png().toBuffer().then((buffer) => sharp(buffer).resize({ width: 1800 }).jpeg({ quality: 88, mozjpeg: true }).toFile(path.join(media, 'zoom-compare.jpg')))
  const zoom = { region, proof: { differingPixels: differing, comparedPixels: region.width * region.height }, scaled: { scale: Math.round(scale * 10000) / 10000, psnrVsLanczos: Math.round(psnr * 100) / 100 } }
  fs.writeFileSync(path.join(here, 'zoom-compare.json'), `${JSON.stringify(zoom, null, 2)}\n`)
  console.log('zoom-compare:', JSON.stringify(zoom))
}

// README hero: three finished pieces side by side, scaled from the real exports.
const heroParts = ['07-app-store-collection', '02-dark-premium', '06-playful'].map((slug) => exportOf(slug)).filter((file): file is string => Boolean(file))
if (heroParts.length === 3) {
  const h = 1100
  const tiles = await Promise.all(heroParts.map((file) => sharp(file).resize({ height: h }).png().toBuffer({ resolveWithObject: true })))
  const gap = 36
  const width = tiles.reduce((sum, tile) => sum + tile.info.width, 0) + gap * 4
  let x = gap
  await sharp({ create: { width, height: h + 2 * gap, channels: 3, background: '#EDEAE4' } })
    .composite(tiles.map((tile) => { const entry = { input: tile.data, left: x, top: gap }; x += tile.info.width + gap; return entry }))
    .png().toBuffer().then((buffer) => sharp(buffer).resize({ width: 1600 }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(root, 'docs', 'media', 'hero.jpg')))
}
const socialPng = exportOf('social-preview')
if (socialPng) await sharp(socialPng).png({ compressionLevel: 9, palette: false }).toFile(path.join(root, 'docs', 'media', 'social-preview.png'))

await client.close()
