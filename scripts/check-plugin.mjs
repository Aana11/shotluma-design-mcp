#!/usr/bin/env node
/**
 * Offline validation of the plugin package and both marketplace catalogs:
 * required fields, portable relative paths, referenced files, skill front matter,
 * pinned engine version, and no machine-specific absolute paths.
 * (CI additionally runs `claude plugin validate`.)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const errors = []
const fail = (message) => errors.push(message)
const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    fail(`${path.relative(ROOT, file)}: ${error.message}`)
    return undefined
  }
}
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const pkg = readJson(path.join(ROOT, 'package.json'))

/** `./relative` path inside base that exists. */
function relPath(base, value, label, { dir = false } = {}) {
  if (typeof value !== 'string' || !value.startsWith('./')) return fail(`${label}: "${value}" must be a relative path starting with ./`)
  const resolved = path.resolve(base, value)
  const relative = path.relative(base, resolved)
  if (relative.startsWith('..') || path.isAbsolute(relative)) return fail(`${label}: "${value}" escapes ${path.relative(ROOT, base) || '.'}`)
  if (!fs.existsSync(resolved)) return fail(`${label}: "${value}" does not exist`)
  if (dir !== fs.statSync(resolved).isDirectory()) return fail(`${label}: "${value}" should be a ${dir ? 'directory' : 'file'}`)
  return resolved
}

function checkPlugin(pluginDir) {
  const rel = path.relative(ROOT, pluginDir)
  // Codex manifest
  const codex = readJson(path.join(pluginDir, '.codex-plugin', 'plugin.json'))
  if (codex) {
    if (!NAME.test(codex.name ?? '') || codex.name.length > 64) fail(`${rel} codex: invalid name "${codex.name}"`)
    if (!SEMVER.test(codex.version ?? '')) fail(`${rel} codex: version must be SemVer`)
    if (!codex.description || codex.description.length > 4000) fail(`${rel} codex: description required (max 4000 chars)`)
    if (!codex.author?.name) fail(`${rel} codex: author.name required`)
    if (codex.skills) relPath(pluginDir, codex.skills, `${rel} codex skills`, { dir: true })
    if (codex.mcpServers) relPath(pluginDir, codex.mcpServers, `${rel} codex mcpServers`)
    const ui = codex.interface ?? {}
    for (const key of ['displayName', 'shortDescription', 'developerName', 'category']) if (!ui[key]) fail(`${rel} codex: interface.${key} required`)
    for (const key of ['composerIcon', 'logo']) relPath(pluginDir, ui[key], `${rel} codex interface.${key}`)
    if (ui.brandColor && !/^#[0-9a-fA-F]{6}$/.test(ui.brandColor)) fail(`${rel} codex: interface.brandColor must be #rrggbb`)
  }
  // Claude Code manifest
  const claude = readJson(path.join(pluginDir, '.claude-plugin', 'plugin.json'))
  if (claude && codex) {
    if (claude.name !== codex.name) fail(`${rel}: Codex and Claude manifests use different names`)
    if (claude.version !== codex.version) fail(`${rel}: Codex and Claude manifest versions differ`)
  }
  // MCP servers
  const mcp = readJson(path.join(pluginDir, '.mcp.json'))
  const servers = Object.entries(mcp?.mcpServers ?? {})
  if (servers.length === 0) fail(`${rel}/.mcp.json: no mcpServers`)
  for (const [server, entry] of servers) {
    if (typeof entry.command !== 'string' || !Array.isArray(entry.args)) fail(`${rel}/.mcp.json ${server}: command and args required`)
    if ('cwd' in entry) fail(`${rel}/.mcp.json ${server}: do not set cwd (machine-specific)`)
    for (const value of [entry.command, ...(entry.args ?? [])]) {
      if (/^([a-zA-Z]:[\\/]|\/|~)/.test(value)) fail(`${rel}/.mcp.json ${server}: absolute path "${value}"`)
    }
    const spec = (entry.args ?? []).find((arg) => pkg && arg.startsWith(`${pkg.name}@`))
    if (!spec) fail(`${rel}/.mcp.json ${server}: must run ${pkg?.name}@<exact version>`)
    else if (!SEMVER.test(spec.slice(pkg.name.length + 1))) fail(`${rel}/.mcp.json ${server}: "${spec}" must pin an exact version (no ranges/latest)`)
    else if (codex && spec !== `${pkg.name}@${codex.version}`) fail(`${rel}/.mcp.json ${server}: runs ${spec} but the plugin is ${codex.version}`)
  }
  // Skills
  const skillsDir = path.join(pluginDir, 'skills')
  const skills = fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir) : []
  if (skills.length === 0) fail(`${rel}: no skills`)
  for (const skill of skills) {
    const file = path.join(skillsDir, skill, 'SKILL.md')
    if (!fs.existsSync(file)) { fail(`${rel}/skills/${skill}: SKILL.md missing`); continue }
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)
    if (!front) { fail(`${rel}/skills/${skill}/SKILL.md: missing front matter`); continue }
    const name = /^name:\s*(.+)$/m.exec(front[1])?.[1]?.trim()
    const description = /^description:\s*(.+)$/m.exec(front[1])?.[1]?.trim()
    if (name !== skill) fail(`${rel}/skills/${skill}/SKILL.md: name "${name}" must equal folder name`)
    if (!description || description.length < 40) fail(`${rel}/skills/${skill}/SKILL.md: description too short`)
  }
  // No machine-specific paths anywhere in the plugin.
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)])
  for (const file of walk(pluginDir)) {
    if (!/\.(json|md|toml|ya?ml|txt|mjs|js|sh|cmd|ps1)$/.test(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    if (/[A-Za-z]:\\\\?Users\\|\/Users\/[A-Za-z]|\/home\/[A-Za-z]/.test(text)) fail(`${path.relative(ROOT, file)}: contains a machine-specific absolute path`)
  }
  return codex?.name
}

// Codex marketplace
const codexMarket = readJson(path.join(ROOT, '.agents', 'plugins', 'marketplace.json'))
const pluginNames = new Map()
if (codexMarket) {
  if (!NAME.test(codexMarket.name ?? '')) fail('codex marketplace: invalid name')
  if (!codexMarket.interface?.displayName) fail('codex marketplace: interface.displayName required')
  for (const entry of codexMarket.plugins ?? []) {
    if (entry.source?.source !== 'local') fail(`codex marketplace ${entry.name}: expected a local source`)
    const dir = relPath(ROOT, entry.source?.path, `codex marketplace ${entry.name} source.path`, { dir: true })
    if (!['AVAILABLE', 'INSTALLED_BY_DEFAULT', 'NOT_AVAILABLE'].includes(entry.policy?.installation)) fail(`codex marketplace ${entry.name}: policy.installation invalid`)
    if (!entry.policy?.authentication) fail(`codex marketplace ${entry.name}: policy.authentication required`)
    if (!entry.category) fail(`codex marketplace ${entry.name}: category required`)
    if (dir) {
      const name = checkPlugin(dir)
      if (name !== entry.name) fail(`codex marketplace entry "${entry.name}" points at plugin "${name}"`)
      pluginNames.set(entry.name, dir)
    }
  }
}

// Claude Code marketplace
const claudeMarket = readJson(path.join(ROOT, '.claude-plugin', 'marketplace.json'))
if (claudeMarket) {
  if (claudeMarket.name !== codexMarket?.name) fail('Claude and Codex marketplaces must share a name')
  if (!claudeMarket.owner?.name) fail('claude marketplace: owner.name required')
  for (const entry of claudeMarket.plugins ?? []) {
    const dir = relPath(ROOT, entry.source, `claude marketplace ${entry.name} source`, { dir: true })
    if (!dir) continue
    const manifest = readJson(path.join(dir, '.claude-plugin', 'plugin.json'))
    if (manifest?.name !== entry.name) fail(`claude marketplace entry "${entry.name}" points at plugin "${manifest?.name}"`)
    if (entry.version && entry.version !== manifest?.version) fail(`claude marketplace ${entry.name}: version ${entry.version} != plugin ${manifest?.version}`)
    if (!pluginNames.has(entry.name)) fail(`claude marketplace lists "${entry.name}", which the Codex marketplace does not`)
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(`✘ ${error}`)
  process.exit(1)
}
console.log(`✔ plugin manifests and marketplaces valid (${[...pluginNames.keys()].join(', ')})`)
