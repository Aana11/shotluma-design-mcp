#!/usr/bin/env node
/**
 * package.json is the single source of truth for the version. This script copies
 * it into every place that must match:
 *
 *   plugins/shotluma-design/.codex-plugin/plugin.json   version
 *   plugins/shotluma-design/.claude-plugin/plugin.json  version
 *   plugins/shotluma-design/.mcp.json                   pinned npm package (<name>@<version>)
 *   plugins/shotluma-design/skills/** /SKILL.md          pinned npm package in commands
 *   README.md, README.zh-CN.md                          pinned npm package in commands
 *   .claude-plugin/marketplace.json                     plugin entry version
 *   marketplace.json (repo root, ZCode)                 plugin entry version
 *   server.json (official MCP Registry)                 version + npm package version
 *   INSTALL.md, llms.txt, docs/INSTALL-CLIENTS.md       pinned npm package in commands
 *
 * The MCP server and CLI read package.json at runtime, so they need no copy.
 *
 *   node scripts/version-sync.mjs            write (run by `npm version`)
 *   node scripts/version-sync.mjs --check    exit 1 if anything is out of sync,
 *                                            or CHANGELOG.md lacks the version
 *   node scripts/version-sync.mjs --check --tag v1.2.3   also require tag == version
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGIN = path.join(ROOT, 'plugins', 'shotluma-design')
const args = process.argv.slice(2)
const check = args.includes('--check')
const tagIndex = args.indexOf('--tag')
const tag = tagIndex >= 0 ? args[tagIndex + 1] : undefined

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const { name, version } = pkg
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const problems = []
if (!SEMVER.test(version)) problems.push(`package.json version "${version}" is not SemVer`)

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
// Exact versions only: dist-tags such as @latest / @beta in docs are left alone.
const pinned = new RegExp(String.raw`${escape(name)}@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?`, 'g')

/** Each target: file, a transform returning the desired text. */
const jsonTarget = (file, mutate) => ({
  file,
  desired(text) {
    const data = JSON.parse(text)
    mutate(data)
    return `${JSON.stringify(data, null, 2)}\n`
  },
})
const textTarget = (file) => ({ file, desired: (text) => text.replace(pinned, `${name}@${version}`) })

const skillFiles = []
const skillsDir = path.join(PLUGIN, 'skills')
for (const entry of fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir) : []) {
  const file = path.join(skillsDir, entry, 'SKILL.md')
  if (fs.existsSync(file)) skillFiles.push(file)
}

const targets = [
  jsonTarget(path.join(PLUGIN, '.codex-plugin', 'plugin.json'), (data) => { data.version = version }),
  jsonTarget(path.join(PLUGIN, '.claude-plugin', 'plugin.json'), (data) => { data.version = version }),
  jsonTarget(path.join(PLUGIN, '.mcp.json'), (data) => {
    for (const server of Object.values(data.mcpServers)) {
      server.args = server.args.map((arg) => (arg.startsWith(`${name}@`) || arg === name ? `${name}@${version}` : arg))
    }
  }),
  jsonTarget(path.join(ROOT, '.claude-plugin', 'marketplace.json'), (data) => {
    for (const plugin of data.plugins) if (plugin.name === 'shotluma-design') plugin.version = version
  }),
  ...(fs.existsSync(path.join(ROOT, 'marketplace.json')) ? [jsonTarget(path.join(ROOT, 'marketplace.json'), (data) => {
    for (const plugin of data.plugins) if (plugin.name === 'shotluma-design') plugin.version = version
  })] : []),
  ...(fs.existsSync(path.join(ROOT, 'server.json')) ? [jsonTarget(path.join(ROOT, 'server.json'), (data) => {
    data.version = version
    for (const item of data.packages ?? []) if (item.registryType === 'npm' && item.identifier === name) item.version = version
  })] : []),
  ...skillFiles.map(textTarget),
  ...['README.md', 'README.zh-CN.md', 'INSTALL.md', 'llms.txt', path.join('docs', 'INSTALL-CLIENTS.md')]
    .map((file) => path.join(ROOT, file)).filter((file) => fs.existsSync(file)).map(textTarget),
]

for (const target of targets) {
  const current = fs.readFileSync(target.file, 'utf8')
  const desired = target.desired(current)
  if (current === desired) continue
  const rel = path.relative(ROOT, target.file)
  if (check) problems.push(`${rel} is out of sync with package.json ${version} (run: node scripts/version-sync.mjs)`)
  else {
    fs.writeFileSync(target.file, desired)
    console.log(`updated ${rel}`)
  }
}

// The .mcp.json must pin an exact version, never a range or dist-tag such as "latest".
const mcp = JSON.parse(fs.readFileSync(path.join(PLUGIN, '.mcp.json'), 'utf8'))
for (const [server, entry] of Object.entries(mcp.mcpServers)) {
  const spec = entry.args.find((arg) => arg.startsWith(`${name}@`))
  if (!spec) problems.push(`.mcp.json server "${server}" does not run ${name}@<version>`)
}

// The official MCP Registry verifies npm ownership through package.json "mcpName" == server.json "name".
if (fs.existsSync(path.join(ROOT, 'server.json'))) {
  const server = JSON.parse(fs.readFileSync(path.join(ROOT, 'server.json'), 'utf8'))
  if (pkg.mcpName !== server.name) problems.push(`package.json mcpName "${pkg.mcpName}" does not match server.json name "${server.name}"`)
  if (typeof server.description !== 'string' || server.description.length > 100) problems.push('server.json description must be 1–100 characters')
}

if (check) {
  const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')
  if (!new RegExp(`^## \\[${escape(version)}\\]`, 'm').test(changelog)) problems.push(`CHANGELOG.md has no "## [${version}]" section`)
  if (tag !== undefined && tag !== `v${version}`) problems.push(`tag "${tag}" does not match package.json version v${version}`)
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`✘ ${problem}`)
  process.exit(1)
}
console.log(check ? `✔ version ${version} consistent across package, plugin manifests, .mcp.json, skills, marketplace and CHANGELOG` : `version ${version} synced`)
