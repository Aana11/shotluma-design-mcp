#!/usr/bin/env node
/**
 * Release-artifact check: packs the npm package, verifies its file list, installs
 * the tarball into an empty temp folder (production dependencies only, as an end
 * user's npx would), then drives the installed bin over stdio MCP: initialize,
 * tools/list, get_server_info (version must match), and a render/export self-test.
 *
 *   node scripts/check-package.mjs [--tarball <file>] [--keep] [--skip-self-test]
 */
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
// npm is a .cmd shim on Windows and needs a shell there; quote arguments ourselves.
const quote = (arg) => (process.platform === 'win32' && /[\s"&|<>^]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg)
// Under `npm run`, npm exports the parent's config as npm_config_* variables. npm 12
// treats an inherited npm_config_allow_scripts like the --allow-scripts flag, which a
// project-scoped install rejects (EALLOWSCRIPTS). The nested npm reads .npmrc itself.
const childEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^npm_config_allow[-_]scripts$/i.test(key)))
const run = (command, argv, options = {}) => {
  const isWin = process.platform === 'win32'
  const result = isWin
    ? spawnSync([command, ...argv.map(quote)].join(' '), { encoding: 'utf8', shell: true, env: childEnv, ...options })
    : spawnSync(command, argv, { encoding: 'utf8', env: childEnv, ...options })
  if (result.status !== 0) throw new Error(`${command} ${argv.join(' ')} failed:\n${result.stderr || result.stdout}`)
  return result.stdout
}
// npm <= 11 prints an array, npm 12 an object keyed by package name.
const first = (json) => (Array.isArray(json) ? json[0] : Object.values(json)[0])
const fail = (message) => {
  console.error(`✘ ${message}`)
  process.exit(1)
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'shotluma-pack-'))
let tarball
const tarIndex = args.indexOf('--tarball')
if (tarIndex >= 0) {
  tarball = path.resolve(args[tarIndex + 1])
} else {
  const packed = JSON.parse(run(npm, ['pack', '--json', '--pack-destination', work], { cwd: ROOT }))
  tarball = path.join(work, first(packed).filename)
}
// List the files of the tarball that is actually checked (with --tarball this may be the
// already-published package; the working tree might not even be built).
function tarballListing(file) {
  const tar = zlib.gunzipSync(fs.readFileSync(file))
  const entries = []
  let manifest
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512)
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '')
    if (!name) break
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/s, '').trim() || '0', 8)
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '')
    const type = String.fromCharCode(header[156] || 48)
    const full = (prefix ? `${prefix}/${name}` : name).replace(/^package\//, '')
    if (type === '0' || type === '\0') {
      entries.push({ path: full, size })
      if (full === 'package.json') manifest = JSON.parse(tar.subarray(offset + 512, offset + 512 + size).toString('utf8'))
    }
    offset += 512 + Math.ceil(size / 512) * 512
  }
  return { name: manifest?.name, version: manifest?.version, size: fs.statSync(file).size, unpackedSize: entries.reduce((sum, e) => sum + e.size, 0), files: entries }
}
const listing = tarballListing(tarball)
const files = listing.files.map((file) => file.path)

// 1. File list
const required = ['package.json', 'dist/cli.js', 'dist/index.js', 'dist/index.d.ts', 'dist/mcp/server.d.ts', 'dist/THIRD_PARTY_LICENSES.txt', 'README.md', 'LICENSE', 'NOTICE', 'CHANGELOG.md']
for (const file of required) if (!files.includes(file)) fail(`package is missing ${file}`)
const forbidden = [/^src\//, /^tests\//, /^\.tmp\//, /^examples\/showcase\//, /^plugins\//, /^\.github\//, /node_modules\//, /\.tgz$/, /\.env/, /\.map$/, /^scripts\//, /tsconfig/]
for (const file of files) for (const pattern of forbidden) if (pattern.test(file)) fail(`package must not contain ${file}`)
const sizeMb = listing.unpackedSize / 1024 / 1024
if (sizeMb > 5) fail(`unpacked package is ${sizeMb.toFixed(1)} MB (> 5 MB): check the files list`)
console.log(`✔ ${listing.name}@${listing.version}: ${files.length} files, ${(listing.size / 1024).toFixed(0)} KB packed, ${sizeMb.toFixed(2)} MB unpacked`)

// 2. Clean install of the tarball (production deps only, no TypeScript)
const app = path.join(work, 'app')
fs.mkdirSync(app)
fs.writeFileSync(path.join(app, 'package.json'), '{"name":"pack-check","private":true}\n')
run(npm, ['install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error', tarball], { cwd: app })
const installed = path.join(app, 'node_modules', ...pkg.name.split('/'))
const cli = path.join(installed, 'dist', 'cli.js')
if (!fs.existsSync(cli)) fail('installed package has no dist/cli.js')
if (fs.existsSync(path.join(app, 'node_modules', 'typescript'))) fail('typescript was installed as a runtime dependency')
const installedPackages = fs.readdirSync(path.join(app, 'node_modules')).flatMap((name) => name.startsWith('@') ? fs.readdirSync(path.join(app, 'node_modules', name)).map((sub) => name + '/' + sub) : [name]).filter((name) => !name.startsWith('.'))
if (installedPackages.length > 15) fail('runtime install pulls ' + installedPackages.length + ' packages (> 15): keep pure-JS dependencies bundled')
const version = execFileSync(process.execPath, [cli, '--version'], { encoding: 'utf8' }).trim()
if (version !== pkg.version) fail(`installed CLI reports ${version}, expected ${pkg.version}`)
console.log(`✔ clean install works (${installedPackages.length} packages: ${installedPackages.join(", ")}); CLI reports ${version}`)

// 3. stdio MCP from the installed copy; stdout must carry only protocol messages.
const projects = path.join(work, 'projects')
fs.mkdirSync(projects)
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [cli, 'serve'],
  cwd: projects,
  stderr: 'pipe',
  env: { ...process.env, SHOTLUMA_CONFIG_DIR: path.join(work, 'config'), SHOTLUMA_WORKSPACE: path.join(work, 'workspace') },
})
const protocolErrors = []
transport.onerror = (error) => protocolErrors.push(error)
const client = new Client({ name: 'pack-check', version: '1.0.0' })
await client.connect(transport)
const serverVersion = client.getServerVersion()
if (serverVersion?.version !== pkg.version) fail(`MCP initialize reports ${serverVersion?.version}, expected ${pkg.version}`)
const tools = (await client.listTools()).tools.map((tool) => tool.name)
for (const tool of ['create_project', 'import_assets', 'apply_operations', 'render_preview', 'validate_design', 'export_design', 'get_server_info']) {
  if (!tools.includes(tool)) fail(`tool ${tool} missing`)
}
const selfTest = !args.includes('--skip-self-test')
const infoResult = await client.callTool({ name: 'get_server_info', arguments: { selfTest } })
const info = JSON.parse(infoResult.content[0].text)
await client.close()
if (protocolErrors.length > 0) fail(`stdio protocol errors: ${protocolErrors.map((error) => error.message).join('; ')}`)
if (info.version !== pkg.version) fail(`get_server_info reports ${info.version}`)
if (selfTest && !info.selfTest?.ok) fail(`self-test failed: ${JSON.stringify(info.selfTest)}`)
console.log(`✔ MCP over stdio: ${tools.length} tools, version ${info.version}${selfTest ? `, self-test ${info.selfTest.output} in ${info.selfTest.ms} ms` : ''}`)

if (args.includes('--keep')) console.log(`kept ${work}`)
else fs.rmSync(work, { recursive: true, force: true })
