/**
 * Builds the Studio UI (index.html, app.js, app.css) from src/studio/ui with esbuild.
 * Used by scripts/bundle.mjs for dist/studio and, in development/tests, in memory.
 */
import fs from 'node:fs'
import path from 'node:path'

export async function buildUi(dir: string): Promise<Record<string, { type: string; body: string }>> {
  const { build } = await import('esbuild')
  const result = await build({ entryPoints: [path.join(dir, 'app.ts')], bundle: true, format: 'iife', target: 'es2022', minify: true, write: false, legalComments: 'none', logLevel: 'silent' })
  return {
    '/': { type: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(dir, 'index.html'), 'utf8') },
    '/app.js': { type: 'text/javascript; charset=utf-8', body: result.outputFiles[0]!.text },
    '/app.css': { type: 'text/css; charset=utf-8', body: fs.readFileSync(path.join(dir, 'app.css'), 'utf8') },
  }
}
