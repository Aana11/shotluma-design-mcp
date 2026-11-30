#!/usr/bin/env node
/**
 * shotluma-design-mcp CLI.
 *
 *   shotluma-design-mcp [serve] [--allow <dir>]... [--browser <exe>] [--no-image-return]
 *   shotluma-design-mcp doctor
 *   shotluma-design-mcp install-browser
 *   shotluma-design-mcp validate <project>
 *   shotluma-design-mcp render <project> [--page <id>]
 *   shotluma-design-mcp export <project> [--out <dir>] [--zip] [--project-copy] [--overwrite]
 */
// stdout carries MCP protocol messages in serve mode; route stray console output to stderr.
console.log = (...args: unknown[]) => console.error(...args)
console.info = (...args: unknown[]) => console.error(...args)
console.debug = (...args: unknown[]) => console.error(...args)

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { loadConfig } from './config.js'
import { DesignError } from './errors.js'
import { log } from './log.js'
import { createMcpServer } from './mcp/server.js'
import { BROWSER_INSTALL_HINT, locateBrowser } from './renderer/browser.js'
import { DesignService } from './service/design-service.js'
import { VERSION } from './version.js'

const out = (value: unknown) => process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`)

const COMMANDS = new Set(['serve', 'doctor', 'install-browser', 'validate', 'render', 'export', 'help', '--help', '-h', 'version', '--version'])

async function serve(argv: string[]) {
  const config = loadConfig(argv)
  const service = new DesignService(config)
  const server = createMcpServer(service)
  server.server.oninitialized = () => {
    const capabilities = server.server.getClientCapabilities()
    if (!capabilities?.roots) return
    server.server.listRoots().then(({ roots }) => {
      const dirs = roots.filter((root) => root.uri.startsWith('file://')).map((root) => fileURLToPath(root.uri))
      if (dirs.length > 0) {
        service.guard.addRoots(dirs)
        log('info', `Added ${dirs.length} client root(s) to the allowed directories.`)
      }
    }).catch(() => undefined)
  }
  const transport = new StdioServerTransport()
  const shutdown = async () => {
    await service.close()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
  process.stdin.on('close', () => void shutdown())
  await server.connect(transport)
  log('info', `v${VERSION} ready on stdio. Allowed directories: ${service.guard.allowedRoots.join(', ')}`)
}

async function doctor(argv: string[]) {
  const config = loadConfig(argv)
  const report: Record<string, unknown> = { version: VERSION, node: process.version, platform: `${process.platform}-${process.arch}`, allowedDirectories: config.allowedRoots }
  let ok = true
  try {
    const location = locateBrowser(config.browserPath)
    report['browser'] = location ?? `not found — ${BROWSER_INSTALL_HINT}`
    if (!location) ok = false
  } catch (error) {
    report['browser'] = (error as Error).message
    ok = false
  }
  if (ok) {
    const service = new DesignService(config)
    try {
      const { Renderer } = await import('./renderer/renderer.js')
      const renderer = new Renderer(config)
      const probe = ['Arial', 'Helvetica', 'Segoe UI', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans', 'Noto Sans CJK SC', 'Noto Sans', 'Yu Gothic', 'DejaVu Sans']
      const page = {
        id: 'doctor', name: 'doctor', width: 400, height: 120, background: { type: 'solid' as const, color: '#ffffff' },
        layers: probe.map((family, index) => ({
          id: `t${index}`, type: 'text' as const, text: 'Aa 中文 日本語', x: 0, y: 0, width: 400, rotation: 0, opacity: 1, visible: true, locked: false,
          style: { fontFamily: family, fontSize: 16, fontWeight: 400, italic: false, color: '#000000', align: 'left' as const, verticalAlign: 'top' as const, lineHeight: 1.2, letterSpacing: 0, textTransform: 'none' as const, underline: false },
        })),
      }
      const project = { schemaVersion: 1 as const, id: 'doctor', name: 'doctor', createdAt: '', updatedAt: '', revision: 0, brand: null, assets: [], pages: [page], audit: [] }
      const result = await renderer.renderPage({ projectDir: process.cwd(), project, page, screenshot: true, measure: false, checkFonts: true })
      report['render'] = { ok: true, ms: result.durationMs, output: `${result.width}x${result.height}` }
      report['fonts'] = Object.fromEntries(result.fonts.map((font, index) => [probe[index], font.status === 'ok' || font.status === 'partial-fallback' ? `available (glyphs rendered by: ${font.used.map((u) => u.family).join(", ")})` : `not installed (fell back to ${font.used.map((u) => u.family).join(', ')})`]))
      await renderer.close()
    } catch (error) {
      report['render'] = { ok: false, error: (error as Error).message }
      ok = false
    } finally {
      await service.close()
    }
  }
  report['status'] = ok ? 'ready' : 'not ready'
  out(report)
  process.exitCode = ok ? 0 : 1
}

function installBrowser() {
  const require = createRequire(import.meta.url)
  const cli = path.join(path.dirname(require.resolve('playwright-core/package.json')), 'cli.js')
  const child = spawn(process.execPath, [cli, 'install', 'chromium'], { stdio: ['ignore', 'inherit', 'inherit'] })
  child.on('exit', (code) => {
    process.exitCode = code ?? 1
  })
}

function option(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  return index >= 0 ? argv[index + 1] : undefined
}

async function oneShot(command: string, argv: string[]) {
  const target = argv.find((arg, index) => !arg.startsWith('--') && !(index > 0 && argv[index - 1]?.startsWith('--') && ['--out', '--page', '--allow', '--root', '--browser'].includes(argv[index - 1]!)))
  if (!target) throw new DesignError('INVALID_INPUT', `Usage: shotluma-design-mcp ${command} <project-dir>`)
  const projectDir = path.resolve(target)
  const allow = argv.includes('--allow') || argv.includes('--root') ? argv : [...argv, '--allow', projectDir, '--allow', process.cwd()]
  const service = new DesignService(loadConfig(allow))
  try {
    if (command === 'validate') {
      const result = await service.validateDesign({ project: projectDir })
      out(result)
      process.exitCode = result.exportReady ? 0 : 2
    } else if (command === 'render') {
      const page = option(argv, '--page')
      const result = await service.renderPreview({ project: projectDir, ...(page ? { pageIds: [page] } : {}) })
      out(result.result.previews.map((preview) => ({ page: preview.pageId, file: preview.file, summary: preview.summary })))
    } else {
      const formats: ('png' | 'zip' | 'project')[] = ['png']
      if (argv.includes('--zip')) formats.push('zip')
      if (argv.includes('--project-copy')) formats.push('project')
      const outDir = option(argv, '--out')
      const result = await service.exportDesign({ project: projectDir, formats, ...(outDir ? { outputDir: path.resolve(outDir) } : {}), overwrite: argv.includes('--overwrite') })
      out({ outputDir: result.outputDir, files: result.files })
    }
  } finally {
    await service.close()
  }
}

const HELP = `shotluma-design-mcp ${VERSION}

Usage:
  shotluma-design-mcp [serve] [--allow <dir>]... [--browser <exe>] [--no-image-return]
      Start the MCP server on stdio (default command).
  shotluma-design-mcp doctor            Check Node, browser, rendering and fonts.
  shotluma-design-mcp install-browser   Download the Chromium build used by playwright-core.
  shotluma-design-mcp validate <project>
  shotluma-design-mcp render <project> [--page <id>]
  shotluma-design-mcp export <project> [--out <dir>] [--zip] [--project-copy] [--overwrite]

Environment: SHOTLUMA_ALLOWED_DIRS, SHOTLUMA_BROWSER_PATH, SHOTLUMA_DISABLE_IMAGE_RETURN=1,
SHOTLUMA_LOG_LEVEL, SHOTLUMA_MAX_* limits (see README).`

async function main() {
  const argv = process.argv.slice(2)
  const command = argv[0] && COMMANDS.has(argv[0]) ? argv[0] : 'serve'
  const rest = command === 'serve' && argv[0] !== 'serve' ? argv : argv.slice(1)
  switch (command) {
    case 'serve': return serve(rest)
    case 'doctor': return doctor(rest)
    case 'install-browser': return installBrowser()
    case 'validate':
    case 'render':
    case 'export': return oneShot(command, rest)
    case 'version':
    case '--version': return out(VERSION)
    default: return out(HELP)
  }
}

main().catch((error: unknown) => {
  const message = error instanceof DesignError ? `${error.code}: ${error.message}` : (error as Error).stack ?? String(error)
  process.stderr.write(`${message}\n`)
  process.exit(1)
})
