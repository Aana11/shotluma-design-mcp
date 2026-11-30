#!/usr/bin/env node
/**
 * Release rehearsal with a real Claude Code client, fully isolated from the
 * developer's own setup (temporary CLAUDE_CONFIG_DIR, npm cache, ShotLuma config
 * and workspace). Nothing is published: a local registry serves two engine builds.
 *
 *   A = current package.json version, B = next patch "-e2e.1" built from a copy.
 *
 *   1. marketplace add (local folder) → plugin install A → claude mcp list (Connected)
 *   2. drive the installed .mcp.json command over stdio: version A, create/import/
 *      render/export a project, grant a folder with `allow`
 *   3. marketplace moves to B → marketplace update → plugin update → version B,
 *      single server, old project reopens/re-exports, granted folder kept
 *   4. plugin uninstall → server gone, project files intact
 *   5. reinstall → project still opens
 *
 *   node scripts/e2e/plugin-lifecycle.mjs --claude <path-to-claude> [--keep]
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const CLAUDE = opt('--claude', 'claude')
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'shotluma-e2e-'))
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const A = pkg.version
const [maj, min, pat] = A.split('-')[0].split('.').map(Number)
const B = `${maj}.${min}.${pat + 1}-e2e.1`
const results = []
const step = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) finish(1)
}
const isWin = process.platform === 'win32'
const q = (a) => (isWin && /[\s"&|<>^#]/.test(a) ? `"${a}"` : a)
const sh = (command, argv, options = {}) => {
  const result = isWin
    ? spawnSync([command, ...argv].map(q).join(' '), { encoding: 'utf8', shell: true, ...options })
    : spawnSync(command, argv, { encoding: 'utf8', ...options })
  return { code: result.status, out: `${result.stdout ?? ''}${result.stderr ?? ''}` }
}
const must = (command, argv, options) => {
  const result = sh(command, argv, options)
  if (result.code !== 0) throw new Error(`${command} ${argv.join(' ')}\n${result.out}`)
  return result.out
}
const npm = isWin ? 'npm.cmd' : 'npm'
const copy = (from, to) => fs.cpSync(from, to, { recursive: true })

let registry
function finish(code) {
  registry?.child.kill()
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed. Work dir: ${W}${args.includes('--keep') ? ' (kept)' : ''}`)
  if (!args.includes('--keep') && code === 0) fs.rmSync(W, { recursive: true, force: true })
  process.exit(code)
}

// ---------------------------------------------------------------------------
// Build A and B tarballs, start the local registry.
const reg = path.join(W, 'registry')
fs.mkdirSync(reg)
must(npm, ['pack', '--pack-destination', reg], { cwd: ROOT })
const srcB = path.join(W, 'src-b')
for (const item of ['src', 'scripts', 'plugins', '.claude-plugin', '.agents', 'docs', 'examples/brand.example.json', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.build.json', 'README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'LICENSE', 'NOTICE', 'ASSET_LICENSES.md']) {
  if (fs.existsSync(path.join(ROOT, item))) copy(path.join(ROOT, item), path.join(srcB, item))
}
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(srcB, 'node_modules'), 'junction')
const pkgB = JSON.parse(fs.readFileSync(path.join(srcB, 'package.json'), 'utf8'))
pkgB.version = B
fs.writeFileSync(path.join(srcB, 'package.json'), `${JSON.stringify(pkgB, null, 2)}\n`)
must(process.execPath, [path.join(srcB, 'scripts', 'version-sync.mjs')], { cwd: srcB })
must(npm, ['pack', '--pack-destination', reg], { cwd: srcB })
// Separate process: this script blocks in spawnSync while npm talks to the registry.
registry = await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'e2e', 'local-registry.mjs'), reg], { stdio: ['ignore', 'pipe', 'inherit'] })
  child.stdout.once('data', (chunk) => resolve({ child, url: chunk.toString().trim() }))
  child.once('exit', (code) => reject(new Error('registry exited ' + code)))
})
// A scoped package needs only its scope redirected; an unscoped one uses the local
// registry for everything (other packages are proxied to npmjs).
fs.writeFileSync(path.join(W, '.npmrc'), pkg.name.startsWith('@') ? `${pkg.name.split('/')[0]}:registry=${registry.url}\n` : `registry=${registry.url}\n`)
step('build engine A and B, local registry', true, `${A} → ${B} at ${registry.url}`)

// Isolated client environment.
const env = {
  ...process.env,
  CLAUDE_CONFIG_DIR: path.join(W, 'claude'),
  npm_config_userconfig: path.join(W, '.npmrc'),
  npm_config_cache: path.join(W, 'npm-cache'),
  SHOTLUMA_CONFIG_DIR: path.join(W, 'user-config'),
  SHOTLUMA_WORKSPACE: path.join(W, 'workspace'),
  MCP_TIMEOUT: '120000',
}
const userProject = path.join(W, 'user-project')
fs.mkdirSync(userProject)
const claude = (...argv) => sh(CLAUDE, argv, { env, cwd: userProject })

// Marketplace folder that we advance from A to B.
const market = path.join(W, 'market')
const publishMarketplace = (from) => {
  for (const item of ['.claude-plugin', '.agents', 'plugins']) {
    fs.rmSync(path.join(market, item), { recursive: true, force: true })
    copy(path.join(from, item), path.join(market, item))
  }
}
publishMarketplace(ROOT)

const installedPath = () => {
  const data = JSON.parse(fs.readFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'plugins', 'installed_plugins.json'), 'utf8'))
  return data.plugins['shotluma-design@shotluma']?.[0]
}
const pluginServers = () => claude('mcp', 'list').out.split(/\r?\n/).filter((line) => line.includes('shotluma'))

/** Starts the server exactly as the installed plugin's .mcp.json declares it. */
async function connectInstalled() {
  const install = installedPath()
  const mcp = JSON.parse(fs.readFileSync(path.join(install.installPath, '.mcp.json'), 'utf8'))
  const [name, server] = Object.entries(mcp.mcpServers)[0]
  const transport = new StdioClientTransport({ command: server.command, args: server.args, env, cwd: userProject, stderr: 'pipe' })
  const client = new Client({ name: 'e2e', version: '1.0.0' })
  await client.connect(transport)
  const call = async (tool, input) => {
    const result = await client.callTool({ name: tool, arguments: input })
    const json = JSON.parse(result.content.find((c) => c.type === 'text').text)
    if (result.isError) throw new Error(`${tool}: ${json.code} ${json.message}`)
    return json
  }
  return { client, call, name, spec: server.args.find((a) => a.startsWith(`${pkg.name}@`)) }
}

const projectDir = path.join(env.SHOTLUMA_WORKSPACE, 'e2e-promo')
const exportsCount = () => fs.readdirSync(path.join(projectDir, 'exports')).length

try {
  // 1. Install A
  let r = claude('plugin', 'marketplace', 'add', market)
  step('marketplace add', r.code === 0, r.out.trim().split('\n').at(-1))
  r = claude('plugin', 'install', 'shotluma-design@shotluma')
  step('plugin install', r.code === 0 && installedPath()?.version === A, `installed ${installedPath()?.version}`)
  let servers = pluginServers()
  step('client connects to plugin MCP server (A)', servers.length === 1 && servers[0].includes('Connected') && servers[0].includes(`@${A}`), servers.join(' | '))

  // 2. Use A
  let s = await connectInstalled()
  let info = await s.call('get_server_info', { selfTest: true })
  step('running engine is A, self-test passes', info.version === A && info.selfTest.ok && s.client.getServerVersion().version === A, `${info.version}, ${info.selfTest.output}`)
  const tools = (await s.client.listTools()).tools.map((t) => t.name)
  step('tools discovered', tools.length === new Set(tools).size && tools.includes('export_design'), `${tools.length} tools`)
  fs.mkdirSync(env.SHOTLUMA_WORKSPACE, { recursive: true })
  const shot = path.join(env.SHOTLUMA_WORKSPACE, 'screen.png')
  fs.copyFileSync(path.join(ROOT, 'tests', 'fixtures', 'phone-notes.png'), shot)
  const created = await s.call('create_project', { name: 'E2E', directory: projectDir, width: 1080, height: 1920 })
  const pageId = created.pages[0].id
  const imported = await s.call('import_assets', { project: created.projectId, assets: [{ path: shot, purpose: 'screenshot' }] })
  await s.call('apply_operations', { project: created.projectId, operations: [
    { op: 'set_background', pageId, background: { type: 'solid', color: '#101820' } },
    { op: 'add_layer', pageId, layer: { type: 'device', frame: 'phone', assetId: imported.assets[0].id, x: 240, y: 520, width: 600 } },
    { op: 'add_layer', pageId, layer: { type: 'text', text: 'Plugin E2E', x: 80, y: 160, width: 920, style: { fontSize: 96, fontWeight: 800, color: '#ffffff', align: 'center' } } },
  ] })
  await s.call('render_preview', { project: created.projectId })
  const exported = await s.call('export_design', { project: created.projectId, formats: ['png'] })
  const png = exported.files.find((f) => f.format === 'png')
  step('design created, rendered and exported with A', png?.width === 1080 && png?.height === 1920 && fs.existsSync(png.path), path.basename(png.path))
  const assetSha = imported.assets[0].sha256
  await s.client.close()
  const granted = path.join(W, 'granted-folder')
  fs.mkdirSync(granted)
  r = sh('npx', ['-y', `${pkg.name}@${A}`, 'allow', granted], { env, cwd: userProject })
  step('grant a folder via allow (A)', r.code === 0 && r.out.includes('granted-folder'))

  // 3. Update to B
  publishMarketplace(srcB)
  r = claude('plugin', 'marketplace', 'update', 'shotluma')
  step('marketplace update', r.code === 0, r.out.trim().split('\n').at(-1))
  r = claude('plugin', 'update', 'shotluma-design@shotluma')
  step('plugin update', r.code === 0 && installedPath()?.version === B, `installed ${installedPath()?.version}`)
  servers = pluginServers()
  step('client runs B, one registration only', servers.length === 1 && servers[0].includes('Connected') && servers[0].includes(`@${B}`), servers.join(' | '))
  s = await connectInstalled()
  info = await s.call('get_server_info', {})
  step('running engine is B', info.version === B && s.spec === `${pkg.name}@${B}`, info.version)
  step('granted folder survived the update', info.allowedDirectories.some((d) => d.toLowerCase() === path.resolve(granted).toLowerCase()))
  const reopened = await s.call('open_project', { project: projectDir })
  const before = exportsCount()
  await s.call('export_design', { project: reopened.projectId, formats: ['png'] })
  step('project from A opens and exports with B', reopened.assets[0].sha256 === assetSha && exportsCount() === before + 1)
  await s.client.close()

  // 4. Uninstall
  r = claude('plugin', 'uninstall', 'shotluma-design@shotluma')
  step('plugin uninstall', r.code === 0, r.out.trim().split('\n').at(-1))
  servers = pluginServers()
  step('server no longer loaded', servers.length === 0)
  step('user project, assets and exports intact', fs.existsSync(path.join(projectDir, 'design.json')) && fs.existsSync(png.path) && fs.readdirSync(path.join(projectDir, 'assets')).length === 1)

  // 5. Reinstall
  r = claude('plugin', 'install', 'shotluma-design@shotluma')
  servers = pluginServers()
  step('reinstall', r.code === 0 && servers.length === 1 && servers[0].includes(`@${B}`) && servers[0].includes('Connected'))
  s = await connectInstalled()
  const again = await s.call('open_project', { project: projectDir })
  step('existing project usable after reinstall', again.pages.length === 1)
  await s.client.close()
  claude('plugin', 'uninstall', 'shotluma-design@shotluma')
  claude('plugin', 'marketplace', 'remove', 'shotluma')
} catch (error) {
  step('unexpected error', false, error.stack ?? String(error))
}
finish(0)
