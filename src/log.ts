/**
 * Logging goes to stderr only: stdout is reserved for MCP protocol messages.
 * Never log image bytes, data URLs, or environment values.
 */
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const
type Level = keyof typeof LEVELS

const threshold = LEVELS[(process.env['SHOTLUMA_LOG_LEVEL'] as Level | undefined) ?? 'info'] ?? LEVELS.info

const scrub = (value: unknown): unknown => {
  if (typeof value === 'string') {
    return value.replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{16,}/gi, 'data:<redacted>')
  }
  return value
}

export function log(level: Level, message: string, extra?: Record<string, unknown>): void {
  if (LEVELS[level] < threshold) return
  const line = extra
    ? `${message} ${JSON.stringify(extra, (_key, value: unknown) => scrub(value))}`
    : message
  process.stderr.write(`[shotluma-design-mcp] ${level.toUpperCase()} ${scrub(line) as string}\n`)
}
