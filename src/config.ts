import path from 'node:path'

/** Resource limits. All are configurable through environment variables. */
export type Limits = {
  maxCanvasSide: number
  maxCanvasPixels: number
  maxAssetBytes: number
  maxAssetPixels: number
  maxPagesPerExport: number
  maxLayersPerPage: number
  maxOperationsPerBatch: number
  maxAssetsPerImport: number
  previewMaxSide: number
  renderTimeoutMs: number
}

export type ServerConfig = {
  /** Directories the server may read assets from and write projects/exports to. */
  allowedRoots: string[]
  limits: Limits
  /** When false, render_preview never returns image content, even with consent. */
  allowImageReturn: boolean
  /** Explicit Chromium/Chrome/Edge executable. */
  browserPath?: string
}

const num = (value: string | undefined, fallback: number) => {
  const parsed = value === undefined ? Number.NaN : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function loadLimits(env: NodeJS.ProcessEnv = process.env): Limits {
  return {
    maxCanvasSide: num(env['SHOTLUMA_MAX_CANVAS_SIDE'], 8192),
    maxCanvasPixels: num(env['SHOTLUMA_MAX_CANVAS_PIXELS'], 40_000_000),
    maxAssetBytes: num(env['SHOTLUMA_MAX_ASSET_BYTES'], 50 * 1024 * 1024),
    maxAssetPixels: num(env['SHOTLUMA_MAX_ASSET_PIXELS'], 100_000_000),
    maxPagesPerExport: num(env['SHOTLUMA_MAX_PAGES_PER_EXPORT'], 50),
    maxLayersPerPage: num(env['SHOTLUMA_MAX_LAYERS_PER_PAGE'], 500),
    maxOperationsPerBatch: num(env['SHOTLUMA_MAX_OPERATIONS'], 500),
    maxAssetsPerImport: num(env['SHOTLUMA_MAX_ASSETS_PER_IMPORT'], 100),
    previewMaxSide: num(env['SHOTLUMA_PREVIEW_MAX_SIDE'], 1024),
    renderTimeoutMs: num(env['SHOTLUMA_RENDER_TIMEOUT_MS'], 60_000),
  }
}

/**
 * Builds the configuration from CLI flags and environment variables.
 * `--allow <dir>` may repeat; SHOTLUMA_ALLOWED_DIRS uses the platform path delimiter.
 * Without any configured directory the current working directory is the only root.
 */
export function loadConfig(argv: string[] = [], env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const roots: string[] = []
  let allowImageReturn = env['SHOTLUMA_DISABLE_IMAGE_RETURN'] !== '1'
  let browserPath = env['SHOTLUMA_BROWSER_PATH'] || undefined
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if ((arg === '--allow' || arg === '--root') && next) {
      roots.push(next)
      index += 1
    } else if (arg === '--no-image-return') {
      allowImageReturn = false
    } else if (arg === '--browser' && next) {
      browserPath = next
      index += 1
    }
  }
  const envRoots = (env['SHOTLUMA_ALLOWED_DIRS'] ?? '').split(path.delimiter).map((item) => item.trim()).filter(Boolean)
  roots.push(...envRoots)
  if (roots.length === 0) roots.push(process.cwd())
  return {
    allowedRoots: [...new Set(roots.map((root) => path.resolve(root)))],
    limits: loadLimits(env),
    allowImageReturn,
    ...(browserPath ? { browserPath } : {}),
  }
}
