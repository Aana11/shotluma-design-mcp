import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROOT } from '../helpers.js'

const node = (script: string, ...args: string[]) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...args], { encoding: 'utf8' })

describe('release consistency', () => {
  it('every version reference matches package.json and CHANGELOG', () => {
    const result = node('version-sync.mjs', '--check')
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
  })

  it('plugin manifests and marketplaces are valid and portable', () => {
    const result = node('check-plugin.mjs')
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
  })

  it('a mismatched tag is rejected', () => {
    expect(node('version-sync.mjs', '--check', '--tag', 'v0.0.0-nope').status).toBe(1)
  })

  it('the plugin runs exactly the engine version it declares, once', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { name: string; version: string }
    const mcp = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins', 'shotluma-design', '.mcp.json'), 'utf8')) as { mcpServers: Record<string, { args: string[] }> }
    expect(Object.keys(mcp.mcpServers)).toEqual(['shotluma-design'])
    expect(mcp.mcpServers['shotluma-design']!.args).toContain(`${pkg.name}@${pkg.version}`)
  })
})
