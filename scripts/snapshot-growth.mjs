import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const repo = 'Aana11/shotluma-design-mcp'
const name = 'shotluma-design-mcp'
const defaultDir = path.join(os.homedir(), '.shotluma-growth')
const outputDir = path.resolve(process.env.SHOTLUMA_GROWTH_DIR ?? defaultDir)
const repoDir = path.resolve(import.meta.dirname, '..')
const relative = path.relative(repoDir, outputDir)
if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) {
  throw new Error('Use a private growth snapshot directory outside this repository.')
}

async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(new URL(url).host + ' returned HTTP ' + response.status)
  return response.json()
}

async function gh(endpoint) {
  try {
    const { stdout } = await execute('gh', ['api', endpoint], { timeout: 25_000, windowsHide: true })
    return JSON.parse(stdout)
  } catch (error) {
    const status = /HTTP (\d+)/.exec(error.stderr ?? '')?.[1]
    throw new Error('GitHub request failed' + (status ? ' (HTTP ' + status + ')' : '; check gh availability and auth'))
  }
}

const capturedAt = new Date().toISOString()
const requests = {
  repository: async () => {
    const r = await json('https://api.github.com/repos/' + repo)
    return { stars: r.stargazers_count, forks: r.forks_count }
  },
  views: () => gh('repos/' + repo + '/traffic/views'),
  clones: () => gh('repos/' + repo + '/traffic/clones'),
  referringSites: () => gh('repos/' + repo + '/traffic/popular/referrers'),
  npmDaily: () => json('https://api.npmjs.org/downloads/point/last-day/' + name),
  npmWeekly: () => json('https://api.npmjs.org/downloads/point/last-week/' + name),
  npmDailySeries: () => json('https://api.npmjs.org/downloads/range/last-week/' + name),
  registry: async () => {
    const registry = await json('https://registry.modelcontextprotocol.io/v0.1/servers?search=' + name)
    const record = registry.servers.find(({ server, _meta }) =>
      server.name === 'io.github.Aana11/' + name && _meta['io.modelcontextprotocol.registry/official'].isLatest)
    if (!record) throw new Error('Official registry record not found')
    return { version: record.server.version, ...record._meta['io.modelcontextprotocol.registry/official'] }
  },
  awesomeDirectory: async () => {
    const search = await gh('search/issues?q=repo%3Apunkpeye%2Fawesome-mcp-servers+is%3Apr+shotluma-design-mcp')
    const numbers = [...new Set(search.items.map(({ number }) => number))]
    if (process.argv[2] && /^\d+$/.test(process.argv[2])) numbers.push(Number(process.argv[2]))
    return Promise.all([...new Set(numbers)].map(async (number) => {
      const pull = await gh('repos/punkpeye/awesome-mcp-servers/pulls/' + number)
      return { url: pull.html_url, state: pull.state, mergedAt: pull.merged_at, updatedAt: pull.updated_at }
    }))
  },
}

const data = {}
const errors = {}
const results = await Promise.allSettled(Object.values(requests).map((request) => request()))
for (const [index, key] of Object.keys(requests).entries()) {
  const result = results[index]
  if (result.status === 'fulfilled') data[key] = result.value
  else errors[key] = result.reason.message
}
await fs.mkdir(outputDir, { recursive: true, mode: 0o700 })
const privateDir = await fs.realpath(outputDir)
const privateRelative = path.relative(await fs.realpath(repoDir), privateDir)
if (!privateRelative || (!privateRelative.startsWith('..' + path.sep) && privateRelative !== '..' && !path.isAbsolute(privateRelative))) {
  throw new Error('Snapshot directory resolves inside this repository.')
}
const file = path.join(privateDir, capturedAt.replaceAll(':', '-') + '.json')
await fs.writeFile(file, JSON.stringify({ capturedAt, data, errors }, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
console.log(JSON.stringify({
  file, capturedAt, ...data.repository, views: data.views?.count, uniqueVisitors: data.views?.uniques,
  clones: data.clones?.count, uniqueCloners: data.clones?.uniques, referringSiteCount: data.referringSites?.length,
  npmDaily: data.npmDaily, npmWeekly: data.npmWeekly, registry: data.registry?.version, pr: data.awesomeDirectory, errors,
}, null, 2))
if (Object.keys(errors).length) process.exitCode = 1
