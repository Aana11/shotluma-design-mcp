#!/usr/bin/env node
/**
 * Protocol-level compatibility check for the documented client configurations.
 *
 * Every client (Cursor, OpenCode, VS Code / Copilot, ZCode, DeepSeek Harness, Codex,
 * Claude Code) ultimately launches the same stdio command from its own config file.
 * This script holds those config snippets (the source of truth for
 * docs/INSTALL-CLIENTS.md), parses each one the way its client does, and launches the
 * resulting command exactly — `npx -y shotluma-design-mcp@<version> serve` — against a
 * local registry that serves a freshly packed tarball (nothing is published). For each
 * it performs: MCP initialize, tools/list, list_visual_styles, get_server_info with the
 * render + PNG export self-test. The DeepSeek Harness run also applies that client's
 * environment scrubbing (drops *KEY*, *TOKEN*, *SECRET*, *PASSWORD* and DSH_* variables).
 *
 * This is NOT a real-client test: it proves the configs resolve to a working server.
 *
 *   node scripts/e2e/client-configs.mjs
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const SPEC = `${pkg.name}@${pkg.version}`

/** Config snippets per client, exactly as documented. */
export const CONFIGS = {
  'claude-code': { file: 'plugins/shotluma-design/.mcp.json', format: 'json', text: fs.readFileSync(path.join(ROOT, 'plugins', 'shotluma-design', '.mcp.json'), 'utf8') },
  codex: { file: '~/.codex/config.toml', format: 'toml', text: `[mcp_servers.shotluma-design]\ncommand = "npx"\nargs = ["-y", "${SPEC}", "serve"]\nstartup_timeout_sec = 180\ntool_timeout_sec = 600\n` },
  zcode: { file: 'plugins/shotluma-design/.mcp.json (via .claude-plugin fallback)', format: 'json', text: fs.readFileSync(path.join(ROOT, 'plugins', 'shotluma-design', '.mcp.json'), 'utf8') },
  cursor: { file: '~/.cursor/mcp.json', format: 'json', text: JSON.stringify({ mcpServers: { 'shotluma-design': { type: 'stdio', command: 'npx', args: ['-y', SPEC, 'serve'] } } }, null, 2) },
  'vscode-copilot': { file: '.vscode/mcp.json', format: 'json', text: JSON.stringify({ servers: { 'shotluma-design': { type: 'stdio', command: 'npx', args: ['-y', SPEC, 'serve'] } } }, null, 2) },
  'copilot-portable': { file: '~/.copilot/mcp-config.json or <workspace>/.mcp.json', format: 'json', text: JSON.stringify({ mcpServers: { 'shotluma-design': { type: 'stdio', command: 'npx', args: ['-y', SPEC, 'serve'], tools: ['*'] } } }, null, 2) },
  opencode: { file: 'opencode.json', format: 'json', text: JSON.stringify({ $schema: 'https://opencode.ai/config.json', mcp: { servers: { 'shotluma-design': { type: 'local', command: ['npx', '-y', SPEC, 'serve'], timeout: { startup: 180000 } } } } }, null, 2) },
  'deepseek-harness': { file: '~/.dsh/profiles/<profile>/cordis.patch.yml', format: 'yaml', text: `- insert:\n    - id: mcp-shotluma-design\n      name: '@deepseek-ai/dsh-mcp-client'\n      config:\n        serverName: shotluma\n        transport: stdio\n        command: npx\n        args: ['-y', '${SPEC}', 'serve']\n        toolCallTimeoutMs: 600000\n`, scrubEnv: true },
}

/** Extracts {command, args} the way each client reads its own format. */
export function resolveCommand(name, config) {
  if (config.format === 'json') {
    const data = JSON.parse(config.text)
    const servers = data.mcpServers ?? data.servers ?? data.mcp?.servers ?? {}
    const entry = servers['shotluma-design']
    if (!entry) throw new Error(`${name}: no shotluma-design entry`)
    if (Array.isArray(entry.command)) return { command: entry.command[0], args: entry.command.slice(1) }
    return { command: entry.command, args: entry.args ?? [] }
  }
  if (config.format === 'toml') {
    const command = /^command = "([^"]+)"/m.exec(config.text)?.[1]
    const args = JSON.parse(/^args = (\[.*\])$/m.exec(config.text)?.[1] ?? '[]')
    return { command, args }
  }
  const command = /command: (\S+)/.exec(config.text)?.[1]
  const args = (/args: \[(.*)\]/.exec(config.text)?.[1] ?? '').split(',').map((part) => part.trim().replace(/^'|'$/g, ''))
  return { command, args }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'shotluma-clients-'))
  const reg = path.join(work, 'registry')
  fs.mkdirSync(reg)
  const packed = spawnSync('npm', ['pack', '--pack-destination', reg, '--silent'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' })
  if (packed.status !== 0) throw new Error(`npm pack failed: ${packed.stderr}`)
  const registry = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'e2e', 'local-registry.mjs'), reg], { stdio: ['ignore', 'pipe', 'inherit'] })
    child.stdout.once('data', (chunk) => resolve({ child, url: String(chunk).trim().split(/\s+/).pop() }))
    child.once('exit', (code) => reject(new Error(`registry exited ${code}`)))
  })
  const results = []
  try {
    for (const [name, config] of Object.entries(CONFIGS)) {
      const started = Date.now()
      const { command, args } = resolveCommand(name, config)
      let env = { ...process.env, npm_config_registry: registry.url, npm_config_cache: path.join(work, 'npm-cache'), SHOTLUMA_CONFIG_DIR: path.join(work, 'config'), SHOTLUMA_WORKSPACE: path.join(work, 'workspace') }
      if (config.scrubEnv) env = Object.fromEntries(Object.entries(env).filter(([key]) => !/KEY|PASSWORD|SECRET|TOKEN/i.test(key) && !key.startsWith('DSH_')))
      const client = new Client({ name: `compat-${name}`, version: '1.0.0' })
      try {
        await client.connect(new StdioClientTransport({ command, args, env, cwd: work, stderr: 'ignore' }))
        const tools = (await client.listTools()).tools.map((tool) => tool.name)
        const styles = JSON.parse((await client.callTool({ name: 'list_visual_styles', arguments: { detail: 'summary' } })).content[0].text)
        const info = JSON.parse((await client.callTool({ name: 'get_server_info', arguments: { selfTest: true } })).content[0].text)
        const ok = tools.includes('export_design') && styles.styles.length === 7 && info.version === pkg.version && info.selfTest?.ok === true
        results.push({ client: name, ok, command: [command, ...args].join(' '), tools: tools.length, version: info.version, selfTest: info.selfTest?.output, ms: Date.now() - started })
      } catch (error) {
        results.push({ client: name, ok: false, command: [command, ...args].join(' '), error: error.message })
      } finally {
        await client.close().catch(() => undefined)
      }
    }
  } finally {
    registry.child.kill()
  }
  for (const result of results) console.log(`${result.ok ? '✔' : '✘'} ${result.client.padEnd(18)} ${result.ok ? `${result.tools} tools, v${result.version}, self-test ${result.selfTest}, ${result.ms} ms` : result.error}`)
  fs.writeFileSync(path.join(work, 'results.json'), JSON.stringify(results, null, 2))
  console.log(`\n${results.filter((result) => result.ok).length}/${results.length} configurations launch a working server (protocol level). Details: ${path.join(work, 'results.json')}`)
  process.exit(results.every((result) => result.ok) ? 0 : 1)
}
