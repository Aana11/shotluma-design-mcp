/**
 * The Studio UI talks to the engine only through this interface. HttpTransport is the local
 * loopback implementation; an MCP Apps host can provide another one (postMessage to the host,
 * which calls the same StudioController methods) without changing the UI.
 */
export interface StudioTransport {
  call<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>
  /** Calls onChange whenever the project's design or feedback changes (any process). Returns an unsubscribe function. */
  subscribe(handle: string, onChange: () => void): () => void
  /** URL of a rendered page image (fitted to width). */
  pageImage(handle: string, pageId: string, width: number, revision: number, snapshot?: boolean): string
  /** Handles the opening link pre-registered (projects the assistant opened Studio with). */
  initialProjects(): Promise<{ handle: string; name: string }[]>
}

export class TransportError extends Error {
  constructor(readonly code: string, message: string, readonly details?: unknown) {
    super(message)
  }
}

export class HttpTransport implements StudioTransport {
  private csrf = ''
  private projects: { handle: string; name: string }[] = []

  async init(): Promise<void> {
    const res = await fetch('/session', { credentials: 'same-origin' })
    if (!res.ok) throw new TransportError('UNAUTHENTICATED', 'Open Studio with the link from your assistant.')
    const body = await res.json() as { csrf: string; projects: { handle: string; name: string }[] }
    this.csrf = body.csrf
    this.projects = body.projects
  }

  async initialProjects() { return this.projects }

  async call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const res = await fetch(`/rpc/${method}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Shotluma-Csrf': this.csrf },
      body: JSON.stringify(params),
    })
    const body = await res.json().catch(() => ({ ok: false, code: 'BAD_RESPONSE', message: `HTTP ${res.status}` })) as { ok: boolean; result?: T; code?: string; message?: string; details?: unknown }
    if (!body.ok) throw new TransportError(body.code ?? 'ERROR', body.message ?? 'Request failed', body.details)
    return body.result as T
  }

  subscribe(handle: string, onChange: () => void) {
    const source = new EventSource(`/events?h=${encodeURIComponent(handle)}`)
    source.addEventListener('changed', onChange)
    return () => source.close()
  }

  pageImage(handle: string, pageId: string, width: number, revision: number, snapshot = false) {
    return `/img/render?h=${encodeURIComponent(handle)}&page=${encodeURIComponent(pageId)}&w=${Math.round(width)}&rev=${revision}${snapshot ? '&snapshot=1' : ''}`
  }
}
