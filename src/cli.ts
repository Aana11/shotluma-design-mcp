#!/usr/bin/env node
/**
 * shotluma-design-mcp CLI.
 *
 *   shotluma-design-mcp [serve] [--allow <dir>]... [--browser <exe>] [--no-image-return]
 *   shotluma-design-mcp setup [--no-download] [--skip-render]
 *   shotluma-design-mcp doctor
 *   shotluma-design-mcp info
 *   shotluma-design-mcp allow <dir> | disallow <dir> | allowed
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
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { appDirs, isInstallLocation, isTooBroad, readUserConfig, writeUserConfig } from './app-dirs.js'
import { loadConfig } from './config.js'
import { browserStatus, fontReport, nodeSupported, renderSelfTest, serverInfo } from './diagnostics.js'
import { DesignError } from './errors.js'
import { log } from './log.js'
import { createMcpServer } from './mcp/server.js'
import { StudioServer } from './studio/server.js'
import { DesignService } from './service/design-service.js'
import { VERSION } from './version.js'

const out = (value: unknown) => process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`)

const COMMANDS = new Set([
  'serve', 'setup', 'doctor', 'info', 'allow', 'disallow', 'allowed', 'install-browser',
  'validate', 'render', 'export', 'studio', 'help', '--help', '-h', 'version', '--version', '-v',
])

const userConfig = (argv: string[]) => loadConfig(argv, process.env, { userDefaults: true })

async function serve(argv: string[]) {
  const config = userConfig(argv)
  const service = new DesignService(config)
  const studio = new StudioServer(service)
  const server = createMcpServer(service, studio)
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
    await studio.stop()
    await service.close()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
  process.stdin.on('close', () => void shutdown())
  await server.connect(transport)
  log('info', `v${VERSION} ready on stdio. Allowed directories: ${service.guard.allowedRoots.join(', ')}`)
}

/** Read-only health check: Node, browser, a real render/export, fonts. Never downloads anything. */
async function doctor(argv: string[]) {
  const config = userConfig(argv)
  const info = serverInfo(config)
  const report: Record<string, unknown> = { ...info }
  let ok = info.nodeSupported && info.browser.found
  if (info.browser.found) {
    const selfTest = await renderSelfTest(config)
    report['selfTest'] = selfTest
    if (!selfTest.ok) ok = false
    else report['fonts'] = await fontReport(config).catch((error: Error) => ({ error: error.message }))
  }
  report['status'] = ok ? 'ready' : 'not ready'
  out(report)
  process.exitCode = ok ? 0 : 1
}

function runPlaywrightInstall(args: string[]): Promise<number> {
  const require = createRequire(import.meta.url)
  const cli = path.join(path.dirname(require.resolve('playwright-core/package.json')), 'cli.js')
  return new Promise((resolve) => {
    // Progress goes to stderr so stdout stays machine-readable.
    const child = spawn(process.execPath, [cli, 'install', ...args], { stdio: ['ignore', 2, 2] })
    child.on('error', () => resolve(1))
    child.on('exit', (code) => resolve(code ?? 1))
  })
}

async function installBrowser() {
  process.exitCode = await runPlaywrightInstall(['chromium'])
}

type Step = { step: string; status: 'ok' | 'skipped' | 'warning' | 'failed'; detail?: unknown }

/**
 * Idempotent first-run initialisation. Safe to run any number of times:
 * creates the config folder and default workspace if missing, reuses any
 * existing Chromium/Chrome/Edge, downloads Playwright's Chromium only when no
 * browser is found (into the shared ms-playwright cache, reused by every
 * version), then runs the render/export self-test and the font probe.
 */
async function setup(argv: string[]) {
  const steps: Step[] = []
  const nextSteps: string[] = []
  const dirs = appDirs()
  if (nodeSupported()) {
    steps.push({ step: 'node', status: 'ok', detail: process.version })
  } else {
    steps.push({ step: 'node', status: 'failed', detail: `${process.version} is too old; Node.js 20.10 or newer is required.` })
    nextSteps.push('Install Node.js 20 LTS or newer from https://nodejs.org and run setup again.')
  }
  fs.mkdirSync(dirs.config, { recursive: true })
  steps.push({ step: 'config-directory', status: 'ok', detail: dirs.config })
  fs.mkdirSync(dirs.workspace, { recursive: true })
  steps.push({ step: 'workspace', status: 'ok', detail: dirs.workspace })

  let config = userConfig(argv)
  let browser = browserStatus(config)
  if (browser.found) {
    steps.push({ step: 'browser', status: 'ok', detail: `${browser.source}: ${browser.executablePath}` })
  } else if (argv.includes('--no-download')) {
    steps.push({ step: 'browser', status: 'failed', detail: browser.message })
    nextSteps.push('Run setup without --no-download to download Chromium (about 150 MB, once), or install Google Chrome / Microsoft Edge.')
  } else {
    process.stderr.write('No Chromium-based browser found; downloading Playwright Chromium (one time, shared by all versions)...\n')
    const code = await runPlaywrightInstall(['chromium'])
    config = userConfig(argv)
    browser = browserStatus(config)
    if (browser.found) {
      steps.push({ step: 'browser', status: 'ok', detail: `downloaded: ${browser.executablePath}` })
    } else {
      steps.push({ step: 'browser', status: 'failed', detail: `Chromium download failed (exit ${code}). ${browser.message}` })
      nextSteps.push('Check network/proxy access to the Playwright download CDN, install Google Chrome / Microsoft Edge, or set SHOTLUMA_BROWSER_PATH.')
    }
  }

  if (!browser.found) {
    steps.push({ step: 'render-export-self-test', status: 'skipped', detail: 'no browser' })
  } else if (argv.includes('--skip-render')) {
    steps.push({ step: 'render-export-self-test', status: 'skipped', detail: '--skip-render' })
  } else {
    const selfTest = await renderSelfTest(config)
    steps.push({ step: 'render-export-self-test', status: selfTest.ok ? 'ok' : 'failed', detail: selfTest })
    if (!selfTest.ok) {
      nextSteps.push(process.platform === 'linux'
        ? 'The browser could not render. On Linux install its system libraries once: sudo npx playwright-core install-deps chromium'
        : 'The browser could not render. Run doctor for details, or set SHOTLUMA_BROWSER_PATH to a working Chrome/Edge.')
    } else {
      const fonts = await fontReport(config).catch((error: Error) => ({ error: error.message }))
      const cjk = 'cjkAvailable' in fonts && fonts.cjkAvailable
      steps.push({ step: 'fonts', status: cjk ? 'ok' : 'warning', detail: fonts })
      if (!cjk) nextSteps.push('No CJK system font detected. For Chinese/Japanese/Korean copy install a CJK font (e.g. Noto Sans CJK) or import a font file with import_assets (purpose "font").')
    }
  }
  const failed = steps.some((step) => step.status === 'failed')
  out({ version: VERSION, status: failed ? 'not ready' : 'ready', steps, allowedDirectories: config.allowedRoots, nextSteps })
  process.exitCode = failed ? 1 : 0
}

const sameDir = (a: string, b: string) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b)

/** Grants (or revokes) a directory persistently, in the user config file. */
function allow(argv: string[], grant: boolean) {
  const target = argv.find((arg) => !arg.startsWith('--'))
  if (!target) throw new DesignError('INVALID_INPUT', `Usage: shotluma-design-mcp ${grant ? 'allow' : 'disallow'} <dir>`)
  const dir = path.resolve(target)
  const current = readUserConfig().allowedDirs.map((item) => path.resolve(item))
  if (grant) {
    if (isTooBroad(dir) && !argv.includes('--force')) {
      throw new DesignError('PATH_TOO_BROAD', `${dir} is a filesystem root or your home folder. Grant a specific project folder instead (pass --force only if you really mean it).`)
    }
    if (isInstallLocation(dir)) {
      throw new DesignError('PATH_NOT_ALLOWED', `${dir} is a package/plugin installation folder that is replaced on update. Use a folder of your own.`)
    }
    const allowedDirs = current.some((item) => sameDir(item, dir)) ? current : [...current, dir]
    const file = writeUserConfig({ allowedDirs })
    out({ ok: true, allowedDirs, configFile: file, note: 'Takes effect the next time the MCP server starts (start a new client session).' })
  } else {
    const allowedDirs = current.filter((item) => !sameDir(item, dir))
    const file = writeUserConfig({ allowedDirs })
    out({ ok: true, allowedDirs, configFile: file, removed: allowedDirs.length !== current.length })
  }
}

function option(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  return index >= 0 ? argv[index + 1] : undefined
}

async function oneShot(command: string, argv: string[]) {
  const target = argv.find((arg, index) => !arg.startsWith('--') && !(index > 0 && argv[index - 1]?.startsWith('--') && ['--out', '--page', '--allow', '--root', '--browser'].includes(argv[index - 1]!)))
  if (!target) throw new DesignError('INVALID_INPUT', `Usage: shotluma-design-mcp ${command} <project-dir>`)
  const projectDir = path.resolve(target)
  const allowArgs = argv.includes('--allow') || argv.includes('--root') ? argv : [...argv, '--allow', projectDir, '--allow', process.cwd()]
  const service = new DesignService(loadConfig(allowArgs))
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

/** Foreground Studio for one project (no MCP): Ctrl+C stops it. */
async function studioCommand(argv: string[]) {
  const target = argv.find((arg, index) => !arg.startsWith('--') && !(index > 0 && ['--allow', '--root', '--browser'].includes(argv[index - 1]!)))
  if (!target) throw new DesignError('INVALID_INPUT', 'Usage: shotluma-design-mcp studio <project-dir> [--no-open]')
  const projectDir = path.resolve(target)
  const config = loadConfig(argv.includes('--allow') || argv.includes('--root') ? argv : [...argv, '--allow', projectDir], process.env, { userDefaults: true })
  const service = new DesignService(config)
  service.owner = 'studio'
  const studio = new StudioServer(service)
  const result = await studio.start({ project: projectDir, openBrowser: !argv.includes('--no-open') })
  process.stderr.write(`ShotLuma Studio for ${projectDir} (${result.projectId})\n  ${result.url}\n  ${result.browser.launched ? 'Browser launch requested. If no page appears, paste the link into your browser.' : 'Open this link in your browser.'}\n  Compare or edit, then use Continue with AI and return to your chat to say Continue. Press Ctrl+C to stop.\n`)
  out({ url: result.url, port: result.port, projectId: result.projectId, serviceStatus: 'listening', browserPageStatus: 'unverified', browser: result.browser })
  const stop = async () => { await studio.stop(); await service.close(); process.exit(0) }
  process.on('SIGINT', () => void stop())
  process.on('SIGTERM', () => void stop())
}

const HELP = `shotluma-design-mcp ${VERSION}

Usage:
  shotluma-design-mcp [serve] [--allow <dir>]... [--browser <exe>] [--no-image-return]
      Start the MCP server on stdio (default command).
  shotluma-design-mcp setup [--no-download] [--skip-render]
      First-run initialisation (idempotent): config folder, workspace, browser
      (downloads Chromium only if no Chrome/Edge/Chromium is found), self-test, fonts.
  shotluma-design-mcp doctor            Read-only check: Node, browser, render/export self-test, fonts.
  shotluma-design-mcp info              Version, paths and allowed directories (JSON).
  shotluma-design-mcp allow <dir>       Persistently allow the server to use <dir>.
  shotluma-design-mcp disallow <dir>    Remove a directory granted with allow.
  shotluma-design-mcp allowed           List persistently allowed directories.
  shotluma-design-mcp install-browser   Download the Chromium build used by playwright-core.
  shotluma-design-mcp validate <project>
  shotluma-design-mcp render <project> [--page <id>]
  shotluma-design-mcp export <project> [--out <dir>] [--zip] [--project-copy] [--overwrite]
  shotluma-design-mcp studio <project> [--no-open]
      Optional local web workbench (127.0.0.1 only) to compare, choose, adjust and comment.
  shotluma-design-mcp version           Print the version.

Environment: SHOTLUMA_ALLOWED_DIRS, SHOTLUMA_BROWSER_PATH, SHOTLUMA_WORKSPACE, SHOTLUMA_CONFIG_DIR,
SHOTLUMA_DISABLE_IMAGE_RETURN=1, SHOTLUMA_NO_DEFAULT_WORKSPACE=1, SHOTLUMA_LOG_LEVEL,
SHOTLUMA_MAX_* limits (see README).`

async function main() {
  const argv = process.argv.slice(2)
  const command = argv[0] && COMMANDS.has(argv[0]) ? argv[0] : 'serve'
  const rest = command === 'serve' && argv[0] !== 'serve' ? argv : argv.slice(1)
  switch (command) {
    case 'serve': return serve(rest)
    case 'setup': return setup(rest)
    case 'doctor': return doctor(rest)
    case 'info': return out(serverInfo(userConfig(rest)))
    case 'allow': return allow(rest, true)
    case 'disallow': return allow(rest, false)
    case 'allowed': return out({ allowedDirs: readUserConfig().allowedDirs, defaultWorkspace: appDirs().workspace })
    case 'install-browser': return installBrowser()
    case 'validate':
    case 'render':
    case 'export': return oneShot(command, rest)
    case 'studio': return studioCommand(rest)
    case 'version':
    case '-v':
    case '--version': return out(VERSION)
    default: return out(HELP)
  }
}

main().catch((error: unknown) => {
  const message = error instanceof DesignError ? `${error.code}: ${error.message}` : (error as Error).stack ?? String(error)
  process.stderr.write(`${message}\n`)
  process.exit(1)
})
