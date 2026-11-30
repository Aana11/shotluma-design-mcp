/** Expected, user-facing failure. Tools turn it into a structured `{ ok: false }` result instead of crashing. */
export class DesignError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'DesignError'
  }
}

export const fail = (code: string, message: string, details?: unknown): never => {
  throw new DesignError(code, message, details)
}
