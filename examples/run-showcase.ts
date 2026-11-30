/**
 * Builds seven example designs end-to-end through the MCP server over stdio,
 * exactly as an AI client would: create_project → import_assets →
 * (generate_layout) → apply_operations → render_preview → validate_design →
 * export_design. The design decisions below were authored by an AI assistant;
 * the server only rendered, measured, validated and exported them.
 *
 *   npm run showcase      (builds first)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { deviceGeometry } from '../src/engine/geometry.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fixtures = path.join(root, 'tests', 'fixtures')
const outRoot = path.join(root, 'examples', 'showcase')
const f = (name: string) => path.join(fixtures, name)

type Json = Record<string, any>
type Op = Record<string, unknown>

const client = new Client({ name: 'showcase-runner', version: '1.0.0' })
await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, 'dist', 'cli.js'), '--allow', outRoot, '--allow', fixtures], stderr: 'inherit' }))

async function call(name: string, args: Json): Promise<Json> {
  const result = await client.callTool({ name, arguments: args }) as { content: { type: string; text?: string }[]; isError?: boolean }
  const json = JSON.parse(result.content.find((item) => item.type === 'text')?.text ?? '{}') as Json
  if (result.isError) throw new Error(`${name}: ${json['code']} ${json['message']}`)
  return json
}

const CJK = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif'
const SANS = `"Segoe UI", "Helvetica Neue", Arial, ${CJK}`
const JP = '"Yu Gothic", "Hiragino Sans", "Noto Sans CJK JP", "Microsoft YaHei", sans-serif'

const text = (id: string, value: string, x: number, y: number, width: number, style: Json, extra: Json = {}) =>
  ({ op: 'add_layer', layer: { id, type: 'text', text: value, x, y, width, style: { fontFamily: SANS, ...style }, ...extra } })
const shape = (id: string, kind: string, x: number, y: number, width: number, height: number, fill: unknown, extra: Json = {}) =>
  ({ op: 'add_layer', layer: { id, type: 'shape', shape: kind, x, y, width, height, fill, ...extra } })
const device = (id: string, assetId: string, frame: string, x: number, y: number, width: number, extra: Json = {}) =>
  ({ op: 'add_layer', layer: { id, type: 'device', assetId, frame, x, y, width, ...extra } })
const image = (id: string, assetId: string, x: number, y: number, width: number, extra: Json = {}) =>
  ({ op: 'add_layer', layer: { id, type: 'image', assetId, x, y, width, ...extra } })
const softShadow = (scale = 1) => ({ x: 0, y: 28 * scale, blur: 70 * scale, spread: 0, color: 'rgba(15,23,42,0.28)' })
const onPage = (pageId: string, ops: Op[]) => ops.map((op) => ({ ...op, pageId }))

type Case = {
  slug: string
  title: string
  pages: { name: string; width: number; height: number }[]
  assets: [string, string, string][]
  build: (ids: Record<string, string>, pages: string[], project: string) => Promise<Op[]>
  formats?: string[]
}

const cases: Case[] = [
  {
    slug: '01-single-device-minimal',
    title: 'Single device, minimal (1080×1920)',
    pages: [{ name: 'Minimal', width: 1080, height: 1920 }],
    assets: [['notes', 'phone-notes.png', 'screenshot'], ['logo', 'logo.svg', 'logo']],
    build: async (ids, [p]) => onPage(p!, [
      { op: 'set_background', background: { type: 'solid', color: '#F5F2EC' } },
      shape('halo', 'ellipse', 90, 820, 900, 900, { type: 'radial', cx: 0.5, cy: 0.5, stops: [{ color: '#E8E0D0', at: 0 }, { color: '#F5F2EC', at: 1 }] }),
      image('logo', ids['logo']!, 496, 104, 88),
      text('headline', 'Every idea,\nin one place.', 80, 236, 920, { fontSize: 96, fontWeight: 800, color: '#1A1A1A', align: 'center', lineHeight: 1.06, letterSpacing: -1.5 }),
      text('sub', 'Capture a note in seconds. Find it in one.', 80, 470, 920, { fontSize: 38, fontWeight: 500, color: '#5C5750', align: 'center', lineHeight: 1.35 }),
      device('phone', ids['notes']!, 'phone', 245, 610, 590, { shadow: softShadow(), frameOptions: { color: '#1B1B1D' } }),
    ]),
  },
  {
    slug: '02-two-devices-side',
    title: 'Two devices, side composition (1920×1080)',
    pages: [{ name: 'Side by side', width: 1920, height: 1080 }],
    assets: [['notes', 'phone-notes.png', 'screenshot'], ['stats', 'phone-stats.png', 'screenshot'], ['logo', 'logo.svg', 'logo']],
    build: async (ids, [p]) => onPage(p!, [
      { op: 'set_background', background: { type: 'gradient', gradient: { type: 'linear', angle: 120, stops: [{ color: '#0B1222', at: 0 }, { color: '#1E293B', at: 1 }] }, pattern: { kind: 'grid', color: 'rgba(148,163,184,0.06)', size: 64 } } },
      shape('glow', 'ellipse', 1020, -120, 900, 900, { type: 'radial', cx: 0.5, cy: 0.5, stops: [{ color: 'rgba(56,189,248,0.28)', at: 0 }, { color: 'rgba(56,189,248,0)', at: 1 }] }),
      image('logo', ids['logo']!, 120, 250, 64),
      text('brand', 'Example Notes', 200, 262, 400, { fontSize: 30, fontWeight: 700, color: '#E2E8F0' }),
      text('headline', 'Plan the week.\nSee the progress.', 120, 360, 760, { fontSize: 80, fontWeight: 800, color: '#FFFFFF', lineHeight: 1.08, letterSpacing: -1 }, { highlights: [{ text: 'progress', color: '#38BDF8' }] }),
      text('sub', 'Your notes on one screen, your focus stats on the next — always in sync.', 120, 580, 640, { fontSize: 32, fontWeight: 400, color: '#CBD5E1', lineHeight: 1.45 }),
      text('pill', 'Works offline · 离线可用 · オフライン対応', 120, 720, 560, { fontSize: 24, fontWeight: 600, color: '#BAE6FD', align: 'center' }, { box: { fill: 'rgba(56,189,248,0.14)', padding: 18, cornerRadius: 40, border: { width: 1.5, color: 'rgba(56,189,248,0.45)' } } }),
      device('phone-a', ids['notes']!, 'phone', 990, 104, 412, { shadow: { x: 0, y: 30, blur: 50, spread: 0, color: 'rgba(0,0,0,0.45)' }, frameOptions: { color: '#2A2F3A' } }),
      device('phone-b', ids['stats']!, 'phone', 1480, 170, 380, { shadow: { x: 0, y: 30, blur: 50, spread: 0, color: 'rgba(0,0,0,0.45)' }, frameOptions: { color: '#2A2F3A' } }),
    ]),
  },
  {
    slug: '03-three-devices',
    title: 'Three devices (1290×2796), started from generate_layout then refined',
    pages: [{ name: 'Three screens', width: 1290, height: 2796 }],
    assets: [['notes', 'phone-notes.png', 'screenshot'], ['stats', 'phone-stats.png', 'screenshot'], ['settings', 'phone-settings.png', 'screenshot'], ['logo', 'logo.svg', 'logo']],
    build: async (ids, [p], project) => {
      // Start from the layout engine, then restyle everything.
      const layout = await call('generate_layout', { project, pageId: p, assetIds: [ids['notes'], ids['stats'], ids['settings']], style: 'multi', variants: 1, textArea: 'top', text: { headline: 'One app.\nEvery angle.', subheadline: 'Notes, focus stats and settings — designed as one calm system.' } })
      const ops = layout['variants'][0].operations as Op[]
      // Keep the layout's device placement (non-overlapping, on-canvas) but restyle it,
      // move the row up under a larger headline and label each screen.
      const devices = ops.filter((op) => (op['layer'] as Json | undefined)?.['type'] === 'device').map((op) => op['layer'] as Json)
      const top = Math.min(...devices.map((layer) => layer['y'] as number))
      const shift = 980 - top
      const labels = ['Notes · 笔记', 'Focus · 专注', 'Settings · 设置']
      const restyled: Op[] = devices.flatMap((layer, index) => {
        const height = deviceGeometry('phone', layer['width'] as number, 1080 / 2340).height
        const y = (layer['y'] as number) + shift
        return [
          { op: 'add_layer', pageId: p, layer: { ...layer, y, frameOptions: { color: '#0E0E12', depth: 0.25 }, shadow: { x: 0, y: 30, blur: 36, spread: 0, color: 'rgba(0,0,0,0.5)' } } },
          { ...text(`label-${index}`, labels[index]!, (layer['x'] as number) - 20, y + height + 56, (layer['width'] as number) + 40, { fontSize: 34, fontWeight: 700, color: '#E0E7FF', align: 'center' }, { box: { fill: 'rgba(165,180,252,0.14)', padding: 16, cornerRadius: 40, border: { width: 2, color: 'rgba(165,180,252,0.35)' } } }), pageId: p },
        ]
      })
      restyled.unshift(
        { ...text('headline', 'One app.\nEvery angle.', 80, 330, 1130, { fontSize: 132, fontWeight: 800, color: '#FFFFFF', align: 'center', lineHeight: 1.1, letterSpacing: -2 }), pageId: p },
        { ...text('sub', 'Notes, focus stats and settings —\ndesigned as one calm system.', 80, 660, 1130, { fontSize: 50, color: '#C7D2FE', align: 'center', lineHeight: 1.35 }), pageId: p },
      )
      return [
        { op: 'set_background', pageId: p, background: { type: 'gradient', gradient: { type: 'radial', cx: 0.5, cy: 0.62, stops: [{ color: '#3730A3', at: 0 }, { color: '#0B1023', at: 0.75 }] } } },
        { ...shape('ring', 'ring', -260, 1500, 1810, 1810, 'rgba(165,180,252,0.18)', { stroke: { width: 3, color: 'rgba(165,180,252,0.22)' } }), pageId: p },
        { ...image('logo', ids['logo']!, 585, 140, 120), pageId: p },
        ...restyled,
        { ...text('foot', 'Phone · Tablet · Desktop', 80, 2560, 1130, { fontSize: 40, fontWeight: 600, color: '#A5B4FC', align: 'center', letterSpacing: 4, textTransform: 'uppercase' }), pageId: p },
      ]
    },
  },
  {
    slug: '04-landscape-product-intro',
    title: 'Landscape product introduction (1920×1280)',
    pages: [{ name: 'Product intro', width: 1920, height: 1280 }],
    assets: [['desktop', 'desktop-goals.png', 'screenshot'], ['logo', 'logo.svg', 'logo']],
    build: async (ids, [p]) => onPage(p!, [
      { op: 'set_background', background: { type: 'gradient', gradient: { type: 'linear', angle: 160, stops: [{ color: '#EEF2FF', at: 0 }, { color: '#FFFFFF', at: 0.7 }] } } },
      shape('blob', 'blob', 1180, 520, 980, 980, '#C7D2FE', { opacity: 0.7 }),
      image('logo', ids['logo']!, 110, 230, 72),
      text('kicker', 'FOR TEAMS', 200, 248, 400, { fontSize: 24, fontWeight: 700, color: '#4F46E5', letterSpacing: 6 }),
      text('headline', 'Goals your\nteam can see.', 110, 340, 600, { fontSize: 72, fontWeight: 800, color: '#111827', lineHeight: 1.08, letterSpacing: -1 }),
      text('sub', 'Track every quarterly goal in one shared table, with progress that updates itself.', 110, 540, 560, { fontSize: 28, color: '#4B5563', lineHeight: 1.5 }),
      ...['Live progress bars', 'Due dates at a glance', 'Edit together in real time'].flatMap((label, i) => [
        shape(`dot-${i}`, 'ellipse', 110, 720 + i * 78, 34, 34, '#4F46E5'),
        shape(`tick-${i}`, 'star', 119, 729 + i * 78, 16, 16, '#FFFFFF'),
        text(`feat-${i}`, label, 166, 719 + i * 78, 500, { fontSize: 28, fontWeight: 600, color: '#1F2937' }),
      ]),
      device('browser', ids['desktop']!, 'browser', 730, 262, 1090, { shadow: softShadow(1.3), frameOptions: { chromeColor: '#E5E7EB', addressText: 'app.example.com/goals', color: '#E5E7EB' } }),
    ]),
  },
  {
    slug: '05-tablet-japanese',
    title: 'Tablet introduction with 3D frame and Japanese copy (1080×1350)',
    pages: [{ name: 'Tablet', width: 1080, height: 1350 }],
    assets: [['tablet', 'tablet-library.png', 'screenshot']],
    build: async (ids, [p]) => onPage(p!, [
      { op: 'set_background', background: { type: 'gradient', gradient: { type: 'linear', angle: 165, stops: [{ color: '#115E59', at: 0 }, { color: '#042F2E', at: 1 }] }, pattern: { kind: 'dots', color: 'rgba(204,251,241,0.10)', size: 36 } } },
      text('headline', 'すべての資料を、\nひとつの場所に。', 80, 110, 920, { fontFamily: JP, fontSize: 70, fontWeight: 700, color: '#F0FDFA', lineHeight: 1.25 }),
      text('sub', 'A library for every project — on the bigger screen.', 80, 330, 920, { fontSize: 32, color: '#99F6E4', lineHeight: 1.4 }),
      text('tag', 'Tablet · 2048×1536', 80, 410, 360, { fontSize: 22, fontWeight: 700, color: '#042F2E', letterSpacing: 2, align: 'center' }, { box: { fill: '#5EEAD4', padding: 12, cornerRadius: 30 } }),
      device('tablet', ids['tablet']!, 'tablet', 70, 545, 920, { shadow: { x: 0, y: 40, blur: 80, spread: 0, color: 'rgba(0,0,0,0.45)' }, frameOptions: { color: '#D4D4D8', depth: 0.6 } }),
    ]),
  },
  {
    slug: '06-series-zh',
    title: 'Three-page series with a shared visual system (3 × 1080×1920, Chinese copy)',
    pages: [{ name: '01 灵感', width: 1080, height: 1920 }, { name: '02 专注', width: 1080, height: 1920 }, { name: '03 隐私', width: 1080, height: 1920 }],
    assets: [['notes', 'phone-notes.png', 'screenshot'], ['stats', 'phone-stats.png', 'screenshot'], ['settings', 'phone-settings.png', 'screenshot'], ['logo', 'logo.svg', 'logo']],
    formats: ['png', 'zip', 'project'],
    build: async (ids, pages) => {
      const ink = '#1F1A17'
      const accent = '#EA580C'
      const chrome = (p: string, index: number, headline: string, sub: string, highlight?: string): Op[] => onPage(p, [
        { op: 'set_background', background: { type: 'solid', color: '#FFF7ED' } },
        shape('sun', 'ellipse', [560, -260, 520][index]!, [1380, 1500, 1560][index]!, 900, 900, '#FDBA74', { opacity: 0.45 }),
        image('logo', ids['logo']!, 80, 96, 64),
        text('brand', 'Example Notes', 160, 107, 400, { fontFamily: SANS, fontSize: 30, fontWeight: 700, color: ink }),
        text('index', `0${index + 1} / 03`, 760, 107, 240, { fontFamily: SANS, fontSize: 28, fontWeight: 600, color: '#9A3412', align: 'right', letterSpacing: 2 }),
        text('headline', headline, 80, 230, 920, { fontFamily: CJK, fontSize: 96, fontWeight: 800, color: ink, lineHeight: 1.15 }, highlight ? { highlights: [{ text: highlight, color: accent }] } : {}),
        text('sub', sub, 80, 480, 920, { fontFamily: CJK, fontSize: 40, color: '#7C5E4A', lineHeight: 1.4 }),
      ])
      const pill = (p: string, id: string, label: string, y: number) => onPage(p, [
        text(id, label, 80, y, 330, { fontFamily: CJK, fontSize: 32, fontWeight: 700, color: ink }, { box: { fill: '#FFFFFF', padding: 26, cornerRadius: 28, border: { width: 2, color: '#FED7AA' } } }),
      ])
      const [p1, p2, p3] = pages as [string, string, string]
      return [
        ...chrome(p1, 0, '灵感，\n随手记下。', '笔记、清单、计划，一处搞定。', '随手'),
        ...onPage(p1, [device('phone', ids['notes']!, 'phone', 250, 620, 580, { shadow: softShadow(), frameOptions: { color: '#2B211C' } })]),
        ...chrome(p2, 1, '专注时长，\n一目了然。', '每周数据自动汇总，进步看得见。'),
        ...onPage(p2, [device('phone', ids['stats']!, 'phone', 450, 640, 560, { shadow: softShadow(), frameOptions: { color: '#2B211C' } })]),
        ...pill(p2, 'stat-1', '▲ 18% 本周提升', 900),
        ...pill(p2, 'stat-2', '12 天连续打卡', 1080),
        ...pill(p2, 'stat-3', '4h 32m 专注', 1260),
        ...chrome(p3, 2, '你的数据，\n只在本机。', '同步与隐私设置，清晰可控。'),
        ...onPage(p3, [
          device('phone-a', ids['settings']!, 'phone', 80, 640, 430, { shadow: { x: 0, y: 24, blur: 44, spread: 0, color: 'rgba(15,23,42,0.28)' }, frameOptions: { color: '#2B211C' } }),
          device('phone-b', ids['notes']!, 'phone', 570, 790, 430, { shadow: { x: 0, y: 24, blur: 44, spread: 0, color: 'rgba(15,23,42,0.28)' }, frameOptions: { color: '#2B211C' } }),
        ]),
      ]
    },
  },
  {
    slug: '07-free-composition',
    title: 'Free composition without any preset layout (1200×1500, non-standard)',
    pages: [{ name: 'Free', width: 1200, height: 1500 }],
    assets: [['notes', 'phone-notes.png', 'screenshot'], ['desktop', 'desktop-goals.png', 'screenshot']],
    build: async (ids, [p]) => onPage(p!, [
      { op: 'set_background', background: { type: 'solid', color: '#111827', pattern: { kind: 'dots', color: 'rgba(255,255,255,0.07)', size: 40 } } },
      shape('ring', 'ring', 760, -240, 640, 640, '#A3E635', { stroke: { width: 26, color: 'rgba(163,230,53,0.35)' } }),
      shape('spark', 'spark', 1040, 1290, 120, 120, '#A3E635', { rotation: 12 }),
      shape('wave', 'wave', 60, 510, 300, 70, '#A3E635', { stroke: { width: 6, color: '#A3E635' } }),
      text('headline', 'Build\nyour flow.', 70, 110, 700, { fontSize: 140, fontWeight: 900, color: '#F9FAFB', lineHeight: 0.98, letterSpacing: -4 }, { highlights: [{ text: 'flow', color: '#A3E635' }] }),
      text('sub', 'Desk to pocket, one workspace.', 70, 440, 640, { fontSize: 36, color: '#9CA3AF' }),
      device('window', ids['desktop']!, 'window', 450, 590, 700, { shadow: { x: 0, y: 30, blur: 70, spread: 0, color: 'rgba(0,0,0,0.55)' }, frameOptions: { chromeColor: '#1F2937', color: '#1F2937' } }),
      { op: 'add_layer', layer: {
        id: 'pocket', type: 'group', name: 'phone + caption', x: 70, y: 690, width: 300, height: 760,
        children: [
          { id: 'phone', type: 'device', assetId: ids['notes'], frame: 'thin', x: 0, y: 0, width: 300, frameOptions: { color: '#374151', cornerRadius: 0.08 }, shadow: { x: -8, y: 24, blur: 40, spread: 0, color: 'rgba(0,0,0,0.5)' } },
        ],
      } },
      shape('arrow', 'arrow', 450, 1150, 180, 70, '#A3E635', { stroke: { width: 6, color: '#A3E635' } }),
      text('caption', 'Synced in real time', 660, 1150, 480, { fontSize: 32, fontWeight: 700, color: '#111827', align: 'center' }, { box: { fill: '#A3E635', padding: 18, cornerRadius: 36 } }),
      text('meta', '1200 × 1500 · free layers · groups · shapes', 450, 1290, 600, { fontSize: 22, color: '#6B7280', letterSpacing: 1 }),
    ]),
  },
]

const summary: Json[] = []
fs.mkdirSync(outRoot, { recursive: true })
for (const item of cases) {
  const dir = path.join(outRoot, item.slug)
  fs.rmSync(dir, { recursive: true, force: true })
  const created = await call('create_project', { name: item.title.split(' (')[0], directory: dir, pages: item.pages })
  const project = created['projectId'] as string
  const imported = await call('import_assets', { project, assets: item.assets.map(([, file, purpose]) => ({ path: f(file), purpose })) })
  const ids = Object.fromEntries(item.assets.map(([key], index) => [key, imported['assets'][index].id]))
  const pageIds = (created['pages'] as Json[]).map((page) => page['id'] as string)
  const ops = await item.build(ids, pageIds, project)
  await call('apply_operations', { project, operations: ops })
  const preview = await call('render_preview', { project })
  const validation = await call('validate_design', { project })
  if (!validation['exportReady']) {
    console.error(item.slug, JSON.stringify(validation['issues'].filter((issue: Json) => issue.severity === 'error'), null, 1))
    throw new Error(`${item.slug} is not export-ready`)
  }
  const exported = await call('export_design', { project, formats: item.formats ?? ['png'], outputDir: path.join(dir, 'exports') })
  summary.push({
    case: item.slug,
    title: item.title,
    files: exported['files'].map((file: Json) => path.relative(root, file.path).replace(/\\/g, '/')),
    validation: validation['summary'],
    notes: validation['issues'].filter((issue: Json) => issue.severity !== 'info').map((issue: Json) => `${issue.severity} ${issue.code}: ${issue.message}`),
    fidelity: Object.values(validation['fidelity']).flat().map((report: any) => ({ layer: report.layerId, occlusionMismatch: report.occlusion.mismatchedPixels, source: report.source.mode })),
    renderMs: preview['previews'].map((entry: Json) => entry.renderMs),
  })
  console.error(`✓ ${item.slug}: ${JSON.stringify(validation['summary'])}`)
}
fs.writeFileSync(path.join(outRoot, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
await client.close()
