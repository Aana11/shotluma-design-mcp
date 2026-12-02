/**
 * Deterministic local renderer: one headless Chromium, one isolated context per
 * render, every network request blocked except the renderer's private origin.
 *
 * Preview, inspection, validation and export all go through `renderPage`, so
 * what is checked is exactly what is exported.
 */
import fs from 'node:fs/promises'
import sharp from 'sharp'
import type { Browser, BrowserContext } from 'playwright-core'
import type { ServerConfig } from '../config.js'
import { sha256 } from '../assets/inspect.js'
import type { Rect } from '../engine/geometry.js'
import type { Asset, Page, Project } from '../engine/schema.js'
import { DesignError } from '../errors.js'
import { log } from '../log.js'
import { resolveInsideProject } from '../security/paths.js'
import { launchBrowser, type BrowserLocation } from './browser.js'
import { buildPageHtml, parseFamilies, RENDER_ORIGIN, type HtmlOptions } from './html.js'

export type LayerMeasure = {
  layerId: string
  /** Axis-aligned bounds on the canvas, after rotation/perspective. */
  bounds: Rect
  /** Unrotated size of the layer box. */
  width: number
  height: number
  text?: {
    lines: number
    contentHeight: number
    boxHeight: number
    fixedHeight: boolean
    overflowY: number
    overflowX: number
  }
}

export type FontReport = {
  layerId: string
  requested: string[]
  /** family is the name the platform reports (may be localized, e.g. "蘋方-簡" on macOS). */
  used: { family: string; postScriptName?: string; glyphs: number; custom: boolean }[]
  status: 'ok' | 'partial-fallback' | 'fallback' | 'missing' | 'generic' | 'no-text'
}

export type RenderOutput = {
  width: number
  height: number
  png?: Buffer
  layers: LayerMeasure[]
  fonts: FontReport[]
  /** Requests the renderer refused (anything that is not a project asset). */
  blockedRequests: string[]
  /** Assets that failed the integrity check or could not be read. */
  assetErrors: string[]
  /** Images that failed to decode in the browser. */
  brokenImages: string[]
  fontLoadErrors: string[]
  durationMs: number
}

export type RenderRequest = {
  projectDir: string
  project: Project
  page: Page
  html?: Partial<HtmlOptions>
  screenshot: boolean
  measure: boolean
  checkFonts: boolean
  /** Fit the raster inside this long edge while keeping measurements in canvas coordinates. */
  maxSide?: number
}

type RenderBatch = {
  context: BrowserContext
  tab: import('playwright-core').Page
  verified: Map<string, Promise<Buffer>>
}

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math'])
/** Weight/style words a platform may append to a family name (letters/digits only, lowercase). */
const STYLE_SUFFIX = /^(?:(?:ultra|extra|semi|demi)?(?:thin|hairline|light|regular|normal|book|medium|bold|heavy|black)|italic|oblique|roman|w\d)*$/

type CdpFont = { familyName: string; postScriptName?: string; isCustomFont: boolean; glyphCount: number }

export class Renderer {
  private browser: Browser | null = null
  private launching: Promise<Browser> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  location: BrowserLocation | null = null

  constructor(private readonly config: ServerConfig) {}

  private async getBrowser(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser
    if (!this.launching) {
      this.launching = launchBrowser(this.config.browserPath)
        .then(({ browser, location }) => {
          this.browser = browser
          this.location = location
          browser.on('disconnected', () => {
            this.browser = null
          })
          return browser
        })
        .finally(() => {
          this.launching = null
        })
    }
    return this.launching
  }

  async close(): Promise<void> {
    await this.queue
    const browser = this.browser
    this.browser = null
    if (browser) await browser.close().catch(() => undefined)
  }

  /** Serializes renders so memory use stays predictable. */
  renderPage(request: RenderRequest): Promise<RenderOutput> {
    return this.renderBatch([request]).then(([result]) => {
      if (!result || result.status === 'rejected') throw result?.reason ?? new Error('Missing render result')
      return result.value
    })
  }

  /** Reuse one isolated context, tab and verified asset read per batch. */
  renderBatch(requests: RenderRequest[], verified = new Map<string, Promise<Buffer>>()): Promise<PromiseSettledResult<RenderOutput>[]> {
    const run = this.queue.then(async () => {
      let context: BrowserContext | undefined
      try {
        const browser = await this.getBrowser()
        context = await browser.newContext({
          viewport: { width: 800, height: 800 },
          deviceScaleFactor: 1,
          serviceWorkers: 'block',
          acceptDownloads: false,
          colorScheme: 'light',
          reducedMotion: 'reduce',
          locale: 'en-US',
        })
        context.setDefaultTimeout(this.config.limits.renderTimeoutMs)
        const tab = await context.newPage()
        const results: PromiseSettledResult<RenderOutput>[] = []
        for (const request of requests) {
          try {
            results.push({ status: 'fulfilled', value: await this.renderNow(request, { context, tab, verified }) })
          } catch (reason) {
            results.push({ status: 'rejected', reason })
          }
        }
        return results
      } catch (reason) {
        return requests.map(() => ({ status: 'rejected' as const, reason }))
      } finally {
        await context?.close().catch(() => undefined)
      }
    })
    this.queue = run.catch(() => undefined)
    return run
  }

  private async renderNow(request: RenderRequest, batch: RenderBatch): Promise<RenderOutput> {
    const started = Date.now()
    const { page, project, projectDir } = request
    const assets = new Map(project.assets.map((asset) => [asset.id, asset]))
    const scale = request.maxSide ? Math.min(1, request.maxSide / Math.max(page.width, page.height)) : 1
    const width = Math.max(1, Math.round(page.width * scale))
    const height = Math.max(1, Math.round(page.height * scale))
    const options: HtmlOptions = { mode: 'full', ...request.html, ...(scale < 1 ? { previewScale: scale } : {}) }
    const html = buildPageHtml(page, project.assets, options)
    const blockedRequests: string[] = []
    const assetErrors: string[] = []
    const { context, tab, verified } = batch
    const handler: Parameters<BrowserContext['route']>[1] = async (route) => {
      const url = route.request().url()
      if (url === `${RENDER_ORIGIN}/page.html`) {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html })
        return
      }
      const match = /^https:\/\/shotluma\.invalid\/(asset|font)\/([A-Za-z0-9_-]{1,64})$/.exec(url)
      const asset = match ? assets.get(match[2]!) : undefined
      if (!asset) {
        blockedRequests.push(url.slice(0, 200))
        await route.abort('blockedbyclient')
        return
      }
      try {
        const bytes = await verifiedAsset(verified, projectDir, asset)
        await route.fulfill({ status: 200, contentType: asset.mime, body: bytes })
      } catch (error) {
        assetErrors.push(`${asset.id}: ${(error as Error).message}`)
        await route.abort('failed')
      }
    }
    try {
      await tab.setViewportSize({ width, height })
      await context.route('**/*', handler)
      await tab.goto(`${RENDER_ORIGIN}/page.html`, { waitUntil: 'load' })
      const loadState = await tab.evaluate(LOAD_SCRIPT) as { fontErrors: string[]; broken: string[] }
      if (assetErrors.length > 0) {
        throw new DesignError('ASSET_INTEGRITY', `Render aborted: ${assetErrors.join('; ')}`, assetErrors)
      }

      const layers = request.measure ? await measureLayers(tab, scale) : []
      const registered = new Set(project.assets.filter((asset) => asset.purpose === 'font' && asset.fontFamily).map((asset) => asset.fontFamily!.toLowerCase()))
      const fonts = request.checkFonts ? await checkFonts(context, tab, page, registered) : []

      let png: Buffer | undefined
      if (request.screenshot) {
        png = await tab.screenshot({
          type: 'png',
          clip: { x: 0, y: 0, width, height },
          omitBackground: true,
          animations: 'disabled',
          caret: 'hide',
          scale: 'css',
        })
        const meta = await sharp(png).metadata()
        if (meta.width !== width || meta.height !== height) {
          throw new DesignError('RENDER_SIZE_MISMATCH', `Renderer produced ${meta.width}×${meta.height}, expected ${width}×${height}.`)
        }
      }
      return {
        width,
        height,
        ...(png ? { png } : {}),
        layers,
        fonts,
        blockedRequests,
        assetErrors,
        brokenImages: loadState.broken.map((src) => src.replace(`${RENDER_ORIGIN}/`, '')),
        fontLoadErrors: loadState.fontErrors,
        durationMs: Date.now() - started,
      }
    } catch (error) {
      if (error instanceof DesignError) throw error
      log('error', 'Render failed', { page: page.id, error: (error as Error).message.split('\n')[0] })
      throw new DesignError('RENDER_FAILED', `Rendering page ${page.id} failed: ${(error as Error).message.split('\n')[0]}`)
    } finally {
      await context.unroute('**/*', handler).catch(() => undefined)
    }
  }
}

export function verifiedAsset(cache: Map<string, Promise<Buffer>>, projectDir: string, asset: Asset): Promise<Buffer> {
  const key = JSON.stringify([projectDir, asset.file, asset.sha256])
  const existing = cache.get(key)
  if (existing) return existing
  const pending = readVerifiedAsset(projectDir, asset)
  cache.set(key, pending)
  return pending
}

/** Reads an asset from the project and refuses it when its bytes differ from the recorded SHA-256. */
export async function readVerifiedAsset(projectDir: string, asset: Asset): Promise<Buffer> {
  const file = resolveInsideProject(projectDir, asset.file)
  const bytes = await fs.readFile(file)
  const digest = sha256(bytes)
  if (digest !== asset.sha256) {
    throw new DesignError('ASSET_MODIFIED', `asset file ${asset.file} was modified (sha256 ${digest.slice(0, 12)}… ≠ recorded ${asset.sha256.slice(0, 12)}…)`)
  }
  return bytes
}

async function measureLayers(tab: import('playwright-core').Page, scale: number): Promise<LayerMeasure[]> {
  return tab.evaluate(`(${MEASURE_SCRIPT})(${scale})`) as Promise<LayerMeasure[]>
}

/*
 * In-page scripts are plain strings (not functions) so that no transpiler helper
 * (e.g. esbuild's __name) can leak into the page. The page itself has no scripts.
 */
const LOAD_SCRIPT = `(async () => {
  await document.fonts.ready;
  const images = Array.from(document.images);
  await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const fontErrors = [];
  document.fonts.forEach((face) => { if (face.status === 'error') fontErrors.push(face.family); });
  const broken = images.filter((image) => image.naturalWidth === 0).map((image) => image.getAttribute('src') || '');
  return { fontErrors, broken };
})()`

const MEASURE_SCRIPT = `(scale) => {
  const canvas = document.getElementById('canvas').getBoundingClientRect();
  const round = (value) => Math.round(value * 10) / 10;
  const out = [];
  document.querySelectorAll('[data-layer-id]').forEach((element) => {
    if (getComputedStyle(element).display === 'none') return;
    const rect = element.getBoundingClientRect();
    const item = {
      layerId: element.dataset.layerId,
      bounds: { x: round((rect.left - canvas.left) / scale), y: round((rect.top - canvas.top) / scale), width: round(rect.width / scale), height: round(rect.height / scale) },
      width: round(element.offsetWidth),
      height: round(element.offsetHeight),
    };
    const box = element.querySelector(':scope > .tbox');
    const text = box ? box.querySelector(':scope > .T') : null;
    if (box && text) {
      const boxStyle = getComputedStyle(box);
      const textStyle = getComputedStyle(text);
      const padding = parseFloat(boxStyle.paddingTop) + parseFloat(boxStyle.paddingBottom);
      const lineHeight = parseFloat(textStyle.lineHeight) || parseFloat(textStyle.fontSize) * 1.2;
      const contentHeight = text.offsetHeight + padding;
      const fixedHeight = element.style.height !== '';
      item.text = {
        lines: Math.max(1, Math.round(text.offsetHeight / lineHeight)),
        contentHeight: round(contentHeight),
        boxHeight: round(element.offsetHeight),
        fixedHeight,
        overflowY: fixedHeight ? round(Math.max(0, contentHeight - element.offsetHeight)) : 0,
        overflowX: round(Math.max(0, text.scrollWidth - text.clientWidth)),
      };
    }
    out.push(item);
  });
  return out;
}`

const alnum = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/**
 * Localized family names that platforms report for common CJK system fonts (macOS reports
 * them in the system language). Used when Chromium gives no PostScript name.
 */
export const LOCALIZED_FAMILIES: Record<string, string> = {
  '苹方-简': 'PingFang SC', '蘋方-簡': 'PingFang SC',
  '苹方-繁': 'PingFang TC', '蘋方-繁': 'PingFang TC',
  '苹方-港': 'PingFang HK', '蘋方-港': 'PingFang HK',
  'ヒラギノ角ゴシック': 'Hiragino Sans',
  'ヒラギノ明朝 ProN': 'Hiragino Mincho ProN',
  '冬青黑体简体中文': 'Hiragino Sans GB', '冬青黑體簡體中文': 'Hiragino Sans GB',
  '黑体-简': 'Heiti SC', '黑體-簡': 'Heiti SC',
  '宋体-简': 'Songti SC', '宋體-簡': 'Songti SC',
  '微软雅黑': 'Microsoft YaHei', '微軟雅黑': 'Microsoft YaHei',
  '微软正黑体': 'Microsoft JhengHei', '微軟正黑體': 'Microsoft JhengHei',
  '宋体': 'SimSun', '黑体': 'SimHei',
  '游ゴシック': 'Yu Gothic', 'メイリオ': 'Meiryo',
  '애플 SD 산돌고딕 Neo': 'Apple SD Gothic Neo', '맑은 고딕': 'Malgun Gothic',
}

/**
 * True when a font name reported by Chromium is the requested CSS family. Platforms
 * report faces differently: "PingFang SC" may come back as "PingFangSC-Semibold"
 * (macOS, PostScript-style) and "Segoe UI" as "Segoe UI Semibold". Only a weight/style
 * suffix may follow the family, so "Arial" does not match "Arial Rounded MT".
 */
export function fontNameMatches(reported: string, requested: string): boolean {
  const a = (LOCALIZED_FAMILIES[reported.normalize('NFC')] ?? reported).toLowerCase()
  const b = requested.toLowerCase()
  if (a === b || a.startsWith(`${b} `)) return true
  const na = alnum(a)
  const nb = alnum(b)
  return nb.length >= 3 && na.startsWith(nb) && STYLE_SUFFIX.test(na.slice(nb.length))
}

/** Asks Chromium which platform fonts actually rendered each text layer (detects silent fallback). */
async function checkFonts(context: BrowserContext, tab: import('playwright-core').Page, page: Page, registered: Set<string>): Promise<FontReport[]> {
  const texts: { layerId: string; families: string[]; highlightFamilies: string[] }[] = []
  const walk = (layers: Page['layers']) => {
    for (const layer of layers) {
      if (layer.type === 'text' && layer.visible) {
        texts.push({
          layerId: layer.id,
          families: parseFamilies(layer.style.fontFamily),
          highlightFamilies: (layer.highlights ?? []).flatMap((h) => (h.fontFamily ? parseFamilies(h.fontFamily) : [])),
        })
      }
      if (layer.type === 'group') walk(layer.children)
    }
  }
  walk(page.layers)
  if (texts.length === 0) return []
  const session = await context.newCDPSession(tab)
  try {
    await session.send('DOM.enable')
    await session.send('CSS.enable')
    const { root } = await session.send('DOM.getDocument', { depth: -1 })
    const reports: FontReport[] = []
    for (const text of texts) {
      const used = new Map<string, FontReport['used'][number]>()
      const { nodeIds } = await session.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: `[data-layer-id="${text.layerId}"] .T, [data-layer-id="${text.layerId}"] .T span` })
      for (const nodeId of nodeIds) {
        const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId }) as { fonts: CdpFont[] }
        for (const font of fonts) {
          const key = `${font.familyName}|${font.isCustomFont}`
          const entry = used.get(key) ?? { family: font.familyName, ...(font.postScriptName ? { postScriptName: font.postScriptName } : {}), glyphs: 0, custom: font.isCustomFont }
          entry.glyphs += font.glyphCount
          used.set(key, entry)
        }
      }
      const requested = [...text.families, ...text.highlightFamilies]
      const named = text.families.filter((family) => !GENERIC.has(family.toLowerCase()))
      const usedList = [...used.values()].sort((a, b) => b.glyphs - a.glyphs)
      // The PostScript name is never localized, so it identifies the face where the family name is "蘋方-簡".
      const sameName = (font: { family: string; postScriptName?: string }, family: string) =>
        fontNameMatches(font.family, family) || (font.postScriptName !== undefined && fontNameMatches(font.postScriptName, family))
      // Imported fonts are registered under the user's family name, which may differ from the file's internal name.
      const matches = (family: string) => usedList.some((font) => sameName(font, family) || (font.custom && registered.has(family.toLowerCase())))
      let status: FontReport['status']
      if (usedList.length === 0) status = 'no-text'
      else if (named.length === 0) status = 'generic'
      else if (!named.some(matches)) status = 'missing'
      else if (!matches(named[0]!)) status = 'fallback'
      else if (usedList.every((font) => named.some((family) => sameName(font, family) || (font.custom && registered.has(family.toLowerCase()))))) status = 'ok'
      else status = 'partial-fallback'
      reports.push({ layerId: text.layerId, requested, used: usedList, status })
    }
    return reports
  } finally {
    await session.detach().catch(() => undefined)
  }
}
