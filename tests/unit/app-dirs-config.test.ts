import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { appDirs, isInstallLocation, isTooBroad, readUserConfig, writeUserConfig } from '../../src/app-dirs.js'
import { loadConfig } from '../../src/config.js'
import { tmpDir } from '../helpers.js'

describe('app directories', () => {
  it('follows platform conventions', () => {
    const win = appDirs({ APPDATA: 'C:\\U\\AppData\\Roaming', LOCALAPPDATA: 'C:\\U\\AppData\\Local' }, 'win32', 'C:\\U')
    expect(win.config).toBe(path.join('C:\\U\\AppData\\Roaming', 'ShotLuma'))
    expect(win.cache).toBe(path.join('C:\\U\\AppData\\Local', 'ShotLuma', 'Cache'))
    expect(win.workspace).toBe(path.join('C:\\U', 'Documents', 'ShotLuma'))
    const mac = appDirs({}, 'darwin', '/Users/u')
    expect(mac.config).toBe(path.join('/Users/u', 'Library', 'Application Support', 'ShotLuma'))
    expect(mac.cache).toBe(path.join('/Users/u', 'Library', 'Caches', 'ShotLuma'))
    const linux = appDirs({ XDG_CONFIG_HOME: '/x/config' }, 'linux', '/home/u')
    expect(linux.config).toBe(path.join('/x/config', 'shotluma'))
    expect(linux.cache).toBe(path.join('/home/u', '.cache', 'shotluma'))
  })

  it('honours overrides', () => {
    const dirs = appDirs({ SHOTLUMA_CONFIG_DIR: '/c', SHOTLUMA_CACHE_DIR: '/k', SHOTLUMA_WORKSPACE: '/w' }, 'linux', '/home/u')
    expect(dirs).toEqual({ config: '/c', cache: '/k', workspace: '/w' })
  })

  it('recognises install locations and over-broad grants', () => {
    const home = os.homedir()
    expect(isInstallLocation(path.join(home, '.codex', 'plugins', 'cache', 'shotluma', 'shotluma-design', '0.2.0'))).toBe(true)
    expect(isInstallLocation(path.join(home, '.claude', 'plugins', 'cache', 'x'))).toBe(true)
    expect(isInstallLocation(path.join(home, 'AppData', 'Local', 'npm-cache', '_npx', 'abc'))).toBe(true)
    expect(isInstallLocation(path.join(home, 'project', 'node_modules', 'pkg'))).toBe(true)
    expect(isInstallLocation(path.join(home, 'Documents', 'ShotLuma'))).toBe(false)
    expect(isTooBroad(home)).toBe(true)
    expect(isTooBroad(path.parse(process.cwd()).root)).toBe(true)
    expect(isTooBroad(path.join(home, 'Designs'))).toBe(false)
  })
})

describe('user config', () => {
  it('merges writes and preserves unknown keys', () => {
    const dir = tmpDir('cfg')
    const env = { SHOTLUMA_CONFIG_DIR: dir }
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ custom: 42, allowedDirs: ['/a'] }))
    writeUserConfig({ allowedDirs: ['/a', '/b'] }, env)
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')) as unknown
    expect(raw).toEqual({ custom: 42, allowedDirs: ['/a', '/b'] })
    expect(readUserConfig(env).allowedDirs).toEqual(['/a', '/b'])
  })

  it('tolerates a missing or corrupt file', () => {
    const dir = tmpDir('cfg-bad')
    expect(readUserConfig({ SHOTLUMA_CONFIG_DIR: dir })).toEqual({ allowedDirs: [] })
    fs.writeFileSync(path.join(dir, 'config.json'), '{not json')
    expect(readUserConfig({ SHOTLUMA_CONFIG_DIR: dir })).toEqual({ allowedDirs: [] })
  })

  it('loadConfig keeps the plain behaviour for library callers', () => {
    expect(loadConfig([], {}).allowedRoots).toEqual([path.resolve(process.cwd())])
  })

  it('loadConfig with userDefaults adds granted folders and the workspace, never more', () => {
    const dir = tmpDir('cfg-defaults')
    const granted = path.join(dir, 'granted')
    const workspace = path.join(dir, 'ws')
    const env = { SHOTLUMA_CONFIG_DIR: dir, SHOTLUMA_WORKSPACE: workspace }
    writeUserConfig({ allowedDirs: [granted], browserPath: '/opt/chrome' }, env)
    const config = loadConfig([], env, { userDefaults: true })
    expect(config.allowedRoots[0]).toBe(path.resolve(process.cwd()))
    expect(config.allowedRoots).toContain(path.resolve(granted))
    expect(config.allowedRoots).toContain(path.resolve(workspace))
    expect(config.browserPath).toBe('/opt/chrome')
    for (const root of config.allowedRoots) expect(isTooBroad(root)).toBe(false)
    const explicit = loadConfig(['--allow', granted], { ...env, SHOTLUMA_NO_DEFAULT_WORKSPACE: '1' }, { userDefaults: true })
    expect(explicit.allowedRoots).toEqual([path.resolve(granted)])
  })
})
