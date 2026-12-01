/**
 * Opens a URL in the user's default browser without a shell (arguments are passed as an array).
 * The URL is always a loopback Studio URL built by this package.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

export type BrowserCommand = { command: string; args: string[] }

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

/** Best effort: resolves true when the launcher started. Never throws. */
export function openBrowser(url: string): Promise<{ launched: boolean; command?: string; reason?: string }> {
  const cmd = browserCommand(url)
  if (!cmd) return Promise.resolve({ launched: false, reason: 'No graphical browser launcher for this environment; open the URL manually.' })
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd.command, cmd.args, { stdio: 'ignore', detached: true, shell: false, windowsHide: true })
      child.once('error', (error) => resolve({ launched: false, command: cmd.command, reason: error.message }))
      child.once('spawn', () => { child.unref(); resolve({ launched: true, command: cmd.command }) })
    } catch (error) {
      resolve({ launched: false, command: cmd.command, reason: (error as Error).message })
    }
  })
}
