/**
 * Locates and launches a headless Chromium. Order:
 * 1. --browser / SHOTLUMA_BROWSER_PATH
 * 2. the Chromium build that matches the installed playwright-core
 * 3. any other Playwright-managed Chromium in the local cache
 * 4. a system Chrome / Edge / Chromium installation
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium, type Browser } from 'playwright-core'
import { DesignError } from '../errors.js'
import { log } from '../log.js'

export type BrowserLocation = { executablePath: string; source: string }

const exists = (file: string | undefined): file is string => {
  if (!file) return false
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

function playwrightCacheDirs(): string[] {
  const dirs: string[] = []
  if (process.env['PLAYWRIGHT_BROWSERS_PATH'] && process.env['PLAYWRIGHT_BROWSERS_PATH'] !== '0') dirs.push(process.env['PLAYWRIGHT_BROWSERS_PATH'])
  const home = os.homedir()
  if (process.platform === 'win32') dirs.push(path.join(process.env['LOCALAPPDATA'] ?? path.join(home, 'AppData', 'Local'), 'ms-playwright'))
  else if (process.platform === 'darwin') dirs.push(path.join(home, 'Library', 'Caches', 'ms-playwright'))
  else dirs.push(path.join(process.env['XDG_CACHE_HOME'] ?? path.join(home, '.cache'), 'ms-playwright'))
  return dirs
}

const CACHED_EXECUTABLES = [
  ['chrome-win64', 'chrome.exe'],
  ['chrome-win', 'chrome.exe'],
  ['chrome-linux64', 'chrome'],
  ['chrome-linux', 'chrome'],
  ['chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
  ['chrome-mac-x64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
  ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
  ['chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'],
  ['chrome-mac-x64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'],
]

function cachedChromium(): string | undefined {
  for (const dir of playwrightCacheDirs()) {
    let entries: string[] = []
    try {
      entries = fs.readdirSync(dir).filter((name) => /^chromium-\d+$/.test(name))
    } catch {
      continue
    }
    entries.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    for (const entry of entries) {
      for (const parts of CACHED_EXECUTABLES) {
        const candidate = path.join(dir, entry, ...parts)
        if (exists(candidate)) return candidate
      }
    }
  }
  return undefined
}

function systemBrowsers(): string[] {
  if (process.platform === 'win32') {
    const roots = [process.env['PROGRAMFILES'], process.env['PROGRAMFILES(X86)'], process.env['LOCALAPPDATA']].filter(Boolean) as string[]
    return roots.flatMap((root) => [
      path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(root, 'Chromium', 'Application', 'chrome.exe'),
    ])
  }
  if (process.platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ]
  }
  return ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/microsoft-edge', '/snap/bin/chromium']
}

export function locateBrowser(explicit?: string): BrowserLocation | null {
  if (explicit) {
    if (exists(explicit)) return { executablePath: explicit, source: 'configured path' }
    throw new DesignError('BROWSER_NOT_FOUND', `Configured browser executable does not exist: ${explicit}`)
  }
  try {
    const bundled = chromium.executablePath()
    if (exists(bundled)) return { executablePath: bundled, source: 'playwright-core managed chromium' }
  } catch {
    // playwright-core throws when its registry entry is unknown; fall through.
  }
  const cached = cachedChromium()
  if (cached) return { executablePath: cached, source: 'playwright cache' }
  const system = systemBrowsers().find(exists)
  if (system) return { executablePath: system, source: 'system browser' }
  return null
}

export const BROWSER_INSTALL_HINT = 'Install Chromium with "npx playwright-core install chromium", or point SHOTLUMA_BROWSER_PATH (or --browser) at a Chrome/Edge/Chromium executable.'

export const LAUNCH_ARGS = [
  '--force-color-profile=srgb',
  '--disable-lcd-text',
  '--font-render-hinting=none',
  '--disable-gpu',
  '--disable-extensions',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-sync',
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  '--mute-audio',
]

export async function launchBrowser(explicit?: string): Promise<{ browser: Browser; location: BrowserLocation }> {
  const location = locateBrowser(explicit)
  if (!location) throw new DesignError('BROWSER_NOT_FOUND', `No Chromium-based browser found. ${BROWSER_INSTALL_HINT}`)
  try {
    const browser = await chromium.launch({ executablePath: location.executablePath, headless: true, args: LAUNCH_ARGS })
    log('info', `Renderer started (${location.source}).`)
    return { browser, location }
  } catch (error) {
    throw new DesignError('BROWSER_LAUNCH_FAILED', `Could not start ${location.executablePath}: ${(error as Error).message.split('\n')[0]}. ${BROWSER_INSTALL_HINT}`)
  }
}
