/**
 * Minimal read-only npm registry for release rehearsals: serves every *.tgz in a
 * folder (packuments built from each tarball's package.json). Point a scope at it
 * with an .npmrc line such as `@shotluma:registry=http://127.0.0.1:<port>/` (or `registry=` for an unscoped package: every other package is proxied to npmjs); all
 * other packages keep coming from the public registry.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

/** Reads package/package.json out of an npm tarball (plain ustar, gzip). */
export function readTarballManifest(file) {
  const tar = zlib.gunzipSync(fs.readFileSync(file))
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512)
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '')
    if (!name) break
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/s, '').trim() || '0', 8)
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '')
    const full = prefix ? `${prefix}/${name}` : name
    if (full === 'package/package.json') return JSON.parse(tar.subarray(offset + 512, offset + 512 + size).toString('utf8'))
    offset += 512 + Math.ceil(size / 512) * 512
  }
  throw new Error(`${file}: no package/package.json`)
}

const compareSemver = (a, b) => {
  const parse = (v) => {
    const [core, pre] = v.split('-', 2)
    return { nums: core.split('.').map(Number), pre }
  }
  const x = parse(a)
  const y = parse(b)
  for (let i = 0; i < 3; i += 1) if (x.nums[i] !== y.nums[i]) return x.nums[i] - y.nums[i]
  if (x.pre === y.pre) return 0
  if (!x.pre) return 1
  if (!y.pre) return -1
  return x.pre < y.pre ? -1 : 1
}

const UPSTREAM = 'https://registry.npmjs.org/'

export function startRegistry(dir, port = 0) {
  const server = http.createServer((request, response) => {
    const url = decodeURIComponent((request.url ?? '/').split('?')[0])
    const base = `http://127.0.0.1:${server.address().port}`
    if (url.startsWith('/-/tarballs/')) {
      const file = path.join(dir, path.basename(url))
      if (!fs.existsSync(file)) { response.writeHead(404).end(); return }
      response.writeHead(200, { 'content-type': 'application/octet-stream' })
      fs.createReadStream(file).pipe(response)
      return
    }
    const name = url.replace(/^\//, '')
    const versions = {}
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.tgz'))) {
      const full = path.join(dir, file)
      const manifest = readTarballManifest(full)
      if (manifest.name !== name) continue
      const data = fs.readFileSync(full)
      versions[manifest.version] = {
        ...manifest,
        _id: `${manifest.name}@${manifest.version}`,
        dist: {
          tarball: `${base}/-/tarballs/${file}`,
          shasum: crypto.createHash('sha1').update(data).digest('hex'),
          integrity: `sha512-${crypto.createHash('sha512').update(data).digest('base64')}`,
        },
      }
    }
    const list = Object.keys(versions).sort(compareSemver)
    if (list.length === 0) {
      // Not ours: proxy the packument from the public registry (its tarball URLs stay absolute).
      const upstream = new URL(request.url ?? '/', UPSTREAM)
      https.get(upstream, { headers: { accept: request.headers.accept ?? 'application/json' } }, (reply) => {
        response.writeHead(reply.statusCode ?? 502, { 'content-type': reply.headers['content-type'] ?? 'application/json' })
        reply.pipe(response)
      }).on('error', () => response.writeHead(502).end())
      return
    }
    const stable = list.filter((v) => !v.includes('-'))
    const body = { name, versions, 'dist-tags': { latest: stable.at(-1) ?? list.at(-1) }, time: {} }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` })))
}

// CLI: node local-registry.mjs <dir> [port] — prints the URL on stdout, serves until killed.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { url } = await startRegistry(path.resolve(process.argv[2] ?? '.'), Number(process.argv[3] ?? 0))
  process.stdout.write(`${url}\n`)
}
