#!/usr/bin/env node
/**
 * Bundles the pure-JavaScript runtime dependencies (MCP SDK and its tree, zod,
 * jszip) into dist/ so that `npx shotluma-design-mcp` installs only the native /
 * binary-managing packages (sharp, playwright-core). This cuts the first-start
 * install from ~110 packages to a handful, which keeps MCP clients' startup
 * timeouts from expiring on a cold npm cache.
 *
 * Runs after `tsc` (which still emits the .d.ts files). Overwrites dist/cli.js and
 * dist/index.js with bundled entries sharing code in dist/chunks/, and writes the
 * licenses of every bundled package to dist/THIRD_PARTY_LICENSES.txt.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
// esbuild is only used by the in-memory Studio UI fallback (development); dist ships the built UI.
const external = [...Object.keys(pkg.dependencies ?? {}), 'esbuild']

const result = await build({
  absWorkingDir: ROOT,
  entryPoints: { cli: 'src/cli.ts', index: 'src/index.ts' },
  outdir: 'dist',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node20.10',
  external,
  chunkNames: 'chunks/[name]-[hash]',
  // CommonJS dependencies inside an ESM bundle need a real require().
  banner: { js: "import { createRequire as __shotlumaCreateRequire } from 'node:module'; const require = __shotlumaCreateRequire(import.meta.url);" },
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
})

// Studio UI: static files served from dist/studio (no CDN, no runtime build).
const ui = await build({ absWorkingDir: ROOT, entryPoints: ['src/studio/ui/app.ts'], bundle: true, format: 'iife', target: 'es2022', minify: true, write: false, legalComments: 'none', logLevel: 'warning' })
fs.mkdirSync(path.join(ROOT, 'dist', 'studio'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'dist', 'studio', 'app.js'), ui.outputFiles[0].text)
fs.copyFileSync(path.join(ROOT, 'src', 'studio', 'ui', 'app.css'), path.join(ROOT, 'dist', 'studio', 'app.css'))
fs.copyFileSync(path.join(ROOT, 'src', 'studio', 'ui', 'index.html'), path.join(ROOT, 'dist', 'studio', 'index.html'))
fs.cpSync(path.join(ROOT, 'src', 'style', 'thumbnails'), path.join(ROOT, 'dist', 'catalog'), { recursive: true })

// The shebang must stay on line 1 of the CLI (esbuild keeps it above the banner).
const cli = fs.readFileSync(path.join(ROOT, 'dist', 'cli.js'), 'utf8')
if (!cli.startsWith('#!/usr/bin/env node')) throw new Error('dist/cli.js lost its shebang')

// Collect licenses of bundled third-party packages.
const packages = new Map()
for (const input of Object.keys(result.metafile.inputs)) {
  const match = /node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(input)
  if (!match) continue
  // Inputs are relative to ROOT, or absolute when node_modules resolves elsewhere.
  const dir = path.resolve(ROOT, input.slice(0, match.index + match[0].length))
  if (!packages.has(dir)) packages.set(dir, match[1].replace(/\\/g, '/'))
}
const sections = []
for (const [dir, name] of [...packages].sort((a, b) => a[1].localeCompare(b[1]))) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  const licenseFile = fs.readdirSync(dir).find((file) => /^(licen[cs]e|copying)(\.|$)/i.test(file))
  const text = licenseFile ? fs.readFileSync(path.join(dir, licenseFile), 'utf8').trim() : `License: ${meta.license ?? 'see package'}`
  sections.push(`${name}@${meta.version} (${meta.license ?? 'unknown'})\n${'-'.repeat(60)}\n${text}`)
}
fs.writeFileSync(
  path.join(ROOT, 'dist', 'THIRD_PARTY_LICENSES.txt'),
  `Third-party packages bundled into ${pkg.name} ${pkg.version}\n\n${sections.join('\n\n\n')}\n`,
)
console.error(`bundled ${packages.size} third-party packages; external: ${external.join(', ')}`)
