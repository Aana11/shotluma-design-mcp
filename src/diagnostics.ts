/**
 * Environment information and self-tests shared by the CLI (`doctor`, `setup`,
 * `info`) and the MCP `get_server_info` tool. Nothing here writes to stdout.
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { appDirs, userConfigPath } from './app-dirs.js'
import { loadConfig, type ServerConfig } from './config.js'
import { SCHEMA_VERSION, SUPPORTED_SCHEMA_VERSIONS } from './engine/schema.js'
import { BROWSER_INSTALL_HINT, locateBrowser } from './renderer/browser.js'
import { DesignService } from './service/design-service.js'
import { PACKAGE_NAME, VERSION } from './version.js'

export const MIN_NODE = [20, 10] as const

export function nodeSupported(version: string = process.versions.node): boolean {
  const [major = 0, minor = 0] = version.split('.').map(Number)
  return major > MIN_NODE[0] || (major === MIN_NODE[0] && minor >= MIN_NODE[1])
}

export type BrowserStatus = { found: true; source: string; executablePath: string } | { found: false; message: string }

export function browserStatus(config: ServerConfig): BrowserStatus {
  try {
    const location = locateBrowser(config.browserPath)
    return location ? { found: true, source: location.source, executablePath: location.executablePath } : { found: false, message: BROWSER_INSTALL_HINT }
  } catch (error) {
    return { found: false, message: (error as Error).message }
  }
}

/** Static facts about this server process: no browser launch, no file writes. */
export function serverInfo(config: ServerConfig, allowedRoots: readonly string[] = config.allowedRoots) {
  const dirs = appDirs()
  return {
    name: PACKAGE_NAME,
    version: VERSION,
    projectSchemaVersion: SCHEMA_VERSION,
    readsProjectSchemaVersions: [...SUPPORTED_SCHEMA_VERSIONS],
    node: process.version,
    nodeSupported: nodeSupported(),
    platform: `${process.platform}-${process.arch}`,
    userConfigFile: userConfigPath(),
    defaultWorkspace: dirs.workspace,
    allowedDirectories: [...allowedRoots],
    imageReturnAllowed: config.allowImageReturn,
    browser: browserStatus(config),
  }
}

// 64x128 PNG with a distinct pattern: stands in for a protected screenshot.
async function sampleScreenshot(file: string): Promise<void> {
  const width = 64
  const height = 128
  const pixels = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 3
      pixels[offset] = (x * 4) & 255
      pixels[offset + 1] = (y * 2) & 255
      pixels[offset + 2] = ((x ^ y) * 8) & 255
    }
  }
  await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toFile(file)
}

export type SelfTestResult = { ok: true; ms: number; output: string; fidelityChecked: boolean } | { ok: false; step: string; error: string }

/**
 * Minimal end-to-end test in a throw-away temp folder: create project → import a
 * protected screenshot → add a device and a text layer → export PNG through the
 * integrity/fidelity gate → check the PNG size. Leaves nothing behind.
 */
export async function renderSelfTest(base: ServerConfig = loadConfig()): Promise<SelfTestResult> {
  const started = Date.now()
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'shotluma-selftest-'))
  const service = new DesignService({ ...base, allowedRoots: [temp] })
  let step = 'prepare'
  try {
    const shot = path.join(temp, 'screen.png')
    await sampleScreenshot(shot)
    step = 'create_project'
    const created = await service.createProject({ name: 'Self test', directory: path.join(temp, 'project'), width: 320, height: 400 })
    const pageId = created.pages[0]!.id
    step = 'import_assets'
    const imported = await service.importAssets({ project: created.projectId, assets: [{ path: shot, purpose: 'screenshot' }] })
    step = 'apply_operations'
    await service.applyOperations({ project: created.projectId, operations: [
      { op: 'set_background', pageId, background: { type: 'solid', color: '#f4f1ea' } },
      { op: 'add_layer', pageId, layer: { type: 'device', frame: 'thin', assetId: imported.assets[0]!.id, x: 110, y: 120, width: 100 } },
      { op: 'add_layer', pageId, layer: { type: 'text', text: 'ShotLuma', x: 20, y: 30, width: 280, style: { fontSize: 32, fontWeight: 700, color: '#1d1d1f', align: 'center' } } },
    ] })
    step = 'export_design'
    const exported = await service.exportDesign({ project: created.projectId, formats: ['png'] })
    const png = exported.files.find((file) => file.format === 'png')?.path
    if (!png) throw new Error('export produced no PNG')
    step = 'verify_png'
    const meta = await sharp(png).metadata()
    if (meta.width !== 320 || meta.height !== 400) throw new Error(`exported PNG is ${meta.width}x${meta.height}, expected 320x400`)
    return { ok: true, ms: Date.now() - started, output: `${meta.width}x${meta.height} PNG`, fidelityChecked: true }
  } catch (error) {
    return { ok: false, step, error: (error as Error).message }
  } finally {
    await service.close().catch(() => undefined)
    await fs.rm(temp, { recursive: true, force: true }).catch(() => undefined)
  }
}

const FONT_PROBE = ['Arial', 'Helvetica', 'Segoe UI', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans', 'Noto Sans CJK SC', 'Noto Sans', 'Yu Gothic', 'DejaVu Sans']

/**
 * Renders a probe page with common Latin/CJK families and reports which are
 * installed and which glyphs fell back. Missing fonts are not fatal: the browser
 * falls back, and validate_design reports fallbacks per text layer.
 */
export async function fontReport(config: ServerConfig): Promise<{ available: string[]; missing: string[]; cjkAvailable: boolean }> {
  const { Renderer, LOCALIZED_FAMILIES } = await import('./renderer/renderer.js')
  const renderer = new Renderer(config)
  try {
    const page = {
      id: 'fonts', name: 'fonts', width: 400, height: 120, background: { type: 'solid' as const, color: '#ffffff' },
      layers: FONT_PROBE.map((family, index) => ({
        id: `t${index}`, type: 'text' as const, text: 'Aa 中文 日本語', x: 0, y: 0, width: 400, rotation: 0, opacity: 1, visible: true, locked: false,
        style: { fontFamily: family, fontSize: 16, fontWeight: 400, italic: false, color: '#000000', align: 'left' as const, verticalAlign: 'top' as const, lineHeight: 1.2, letterSpacing: 0, textTransform: 'none' as const, underline: false },
      })),
    }
    const project = { schemaVersion: 1 as const, id: 'fonts', name: 'fonts', createdAt: '', updatedAt: '', revision: 0, brand: null, visualSystem: null, assets: [], pages: [page], audit: [] }
    const result = await renderer.renderPage({ projectDir: os.tmpdir(), project, page, screenshot: false, measure: false, checkFonts: true })
    const available: string[] = []
    const missing: string[] = []
    let cjkAvailable = false
    result.fonts.forEach((font, index) => {
      const family = FONT_PROBE[index]!
      if (font.status === 'ok' || font.status === 'partial-fallback') available.push(family)
      else missing.push(family)
      const names = (used: { family: string; postScriptName?: string }) => [used.family, LOCALIZED_FAMILIES[used.family] ?? '', used.postScriptName ?? ''].join(' ')
      if (font.used.some((used) => /yahei|jhenghei|pingfang|hiragino|heiti|songti|noto ?sans ?cjk|yu ?gothic|source ?han|wenquanyi|simsun|simhei|ms ?gothic|meiryo|malgun|sd ?gothic/i.test(names(used)))) cjkAvailable = true
    })
    return { available, missing, cjkAvailable }
  } finally {
    await renderer.close()
  }
}
