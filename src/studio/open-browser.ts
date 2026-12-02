/**
 * Opens a URL in the user's default browser without a shell (arguments are passed as an array).
 * The URL is always a loopback Studio URL built by this package.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

export type BrowserCommand = { command: string; args: string[] }
export type BrowserLaunch = { launched: boolean; status: 'accepted' | 'requested' | 'failed' | 'not_requested'; command?: string; reason?: string }

export function browserCommand(url: string, platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): BrowserCommand | null {
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/[A-Za-z0-9/_?=&.-]*$/.test(url)) return null
  if (platform === 'win32') return { command: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] }
  if (platform === 'darwin') return { command: 'open', args: [url] }
  // WSL: hand the URL to the Windows side.
  const wsl = Boolean(env['WSL_DISTRO_NAME']) || (() => { try { return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')) } catch { return false } })()
  if (wsl) return { command: 'wslview', args: [url] }
  if (!env['DISPLAY'] && !env['WAYLAND_DISPLAY']) return null // headless: print the URL only
  return { command: 'xdg-open', args: [url] }
}

/** Observe immediate launcher failures without claiming that a browser displayed the page. */
export function openBrowser(url: string): Promise<BrowserLaunch> {
  const cmd = browserCommand(url)
  if (!cmd) return Promise.resolve({ launched: false, status: 'failed', reason: 'No graphical browser launcher for this environment; open the URL manually.' })
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd.command, cmd.args, { stdio: 'ignore', detached: true, shell: false, windowsHide: true })
      const finish = (result: BrowserLaunch) => {
        clearTimeout(timer)
        child.unref()
        resolve(result)
      }
      const timer = setTimeout(() => finish({ launched: true, status: 'requested', command: cmd.command }), 1200)
      child.once('error', (error) => finish({ launched: false, status: 'failed', command: cmd.command, reason: error.message }))
      child.once('exit', (code, signal) => finish(code === 0
        ? { launched: true, status: 'accepted', command: cmd.command }
        : { launched: false, status: 'failed', command: cmd.command, reason: `Launcher exited with ${signal ?? code}.` }))
    } catch (error) {
      resolve({ launched: false, status: 'failed', command: cmd.command, reason: (error as Error).message })
    }
  })
}
