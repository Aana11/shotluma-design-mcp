/**
 * Per-user application directories, following each platform's conventions.
 *
 *            config (user settings)                   cache (temporary renders)          default design workspace
 * Windows    %APPDATA%\ShotLuma                       %LOCALAPPDATA%\ShotLuma\Cache      %USERPROFILE%\Documents\ShotLuma
 * macOS      ~/Library/Application Support/ShotLuma   ~/Library/Caches/ShotLuma          ~/Documents/ShotLuma
 * Linux      $XDG_CONFIG_HOME/shotluma (~/.config)    $XDG_CACHE_HOME/shotluma           $XDG_DOCUMENTS_DIR or ~/Documents/ShotLuma
 *
 * None of these lives inside the npm package or the plugin install directory, so
 * updating or uninstalling the plugin never touches user configuration or projects.
 * Chromium is not stored here: it lives in Playwright's shared cache (ms-playwright),
 * which every version of this package reuses.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export type AppDirs = { config: string; cache: string; workspace: string }

export function appDirs(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform, home: string = os.homedir()): AppDirs {
  let config: string
  let cache: string
  let documents = path.join(home, 'Documents')
  if (platform === 'win32') {
    config = path.join(env['APPDATA'] || path.join(home, 'AppData', 'Roaming'), 'ShotLuma')
    cache = path.join(env['LOCALAPPDATA'] || path.join(home, 'AppData', 'Local'), 'ShotLuma', 'Cache')
  } else if (platform === 'darwin') {
    config = path.join(home, 'Library', 'Application Support', 'ShotLuma')
    cache = path.join(home, 'Library', 'Caches', 'ShotLuma')
  } else {
    config = path.join(env['XDG_CONFIG_HOME'] || path.join(home, '.config'), 'shotluma')
    cache = path.join(env['XDG_CACHE_HOME'] || path.join(home, '.cache'), 'shotluma')
    if (env['XDG_DOCUMENTS_DIR']) documents = env['XDG_DOCUMENTS_DIR']
  }
  return {
    config: env['SHOTLUMA_CONFIG_DIR'] || config,
    cache: env['SHOTLUMA_CACHE_DIR'] || cache,
    workspace: env['SHOTLUMA_WORKSPACE'] || path.join(documents, 'ShotLuma'),
  }
}

export const CONFIG_FILE = 'config.json'

/** User settings persisted by `shotluma-design-mcp allow` (never written by updates). */
export type UserConfig = { allowedDirs: string[]; browserPath?: string }

export function userConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(appDirs(env).config, CONFIG_FILE)
}

export function readUserConfig(env: NodeJS.ProcessEnv = process.env): UserConfig {
  try {
    const raw = JSON.parse(fs.readFileSync(userConfigPath(env), 'utf8')) as Partial<UserConfig>
    return {
      allowedDirs: Array.isArray(raw.allowedDirs) ? raw.allowedDirs.filter((dir): dir is string => typeof dir === 'string' && dir.trim() !== '') : [],
      ...(typeof raw.browserPath === 'string' && raw.browserPath ? { browserPath: raw.browserPath } : {}),
    }
  } catch {
    return { allowedDirs: [] }
  }
}

/** Merges into the existing file (unknown keys are preserved) and writes atomically. */
export function writeUserConfig(update: Partial<UserConfig>, env: NodeJS.ProcessEnv = process.env): string {
  const file = userConfigPath(env)
  let existing: Record<string, unknown> = {}
  try {
    existing = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
  } catch {
    existing = {}
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temp, `${JSON.stringify({ ...existing, ...update }, null, 2)}\n`, 'utf8')
  fs.renameSync(temp, file)
  return file
}

const isWindows = process.platform === 'win32'
const same = (a: string, b: string) => (isWindows ? a.toLowerCase() === b.toLowerCase() : a === b)

/** A filesystem root (`/`, `C:\`) or the home directory itself — too broad to grant implicitly. */
export function isTooBroad(dir: string, home: string = os.homedir()): boolean {
  const resolved = path.resolve(dir)
  return same(resolved, path.parse(resolved).root) || same(resolved, path.resolve(home))
}

/**
 * True when the directory is a package/plugin installation rather than a user
 * workspace (npx cache, node_modules, Codex or Claude Code plugin caches). Design
 * projects must never be stored there: those folders are replaced on update.
 */
export function isInstallLocation(dir: string): boolean {
  const parts = path.resolve(dir).split(/[\\/]+/).map((part) => part.toLowerCase())
  if (parts.includes('node_modules') || parts.includes('_npx')) return true
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (parts[index] === 'plugins' && (parts[index + 1] === 'cache' || parts[index + 1] === 'marketplaces')) return true
  }
  return false
}
