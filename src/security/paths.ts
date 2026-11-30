import fs from 'node:fs'
import path from 'node:path'
import { DesignError } from '../errors.js'

const isWindows = process.platform === 'win32'
const norm = (value: string) => (isWindows ? value.toLowerCase() : value)

/** True when `child` equals `parent` or lies inside it (pure path math, no I/O). */
export function isInside(parent: string, child: string): boolean {
  const relative = path.relative(norm(parent), norm(child))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/** realpath of the path, or of its nearest existing ancestor joined with the missing tail. */
function realpathLenient(target: string): string {
  let current = target
  const tail: string[] = []
  for (;;) {
    try {
      const real = fs.realpathSync.native(current)
      return tail.length > 0 ? path.join(real, ...tail.reverse()) : real
    } catch {
      const parent = path.dirname(current)
      if (parent === current) return target
      tail.push(path.basename(current))
      current = parent
    }
  }
}

/**
 * Restricts file access to configured roots. Symbolic links are resolved
 * before the check, so a link inside a root that points outside is refused.
 */
export class PathGuard {
  private readonly roots: string[]

  constructor(roots: string[]) {
    this.roots = roots.map((root) => realpathLenient(path.resolve(root)))
  }

  get allowedRoots(): readonly string[] {
    return this.roots
  }

  addRoots(roots: string[]): void {
    for (const root of roots) {
      const real = realpathLenient(path.resolve(root))
      if (!this.roots.some((existing) => norm(existing) === norm(real))) this.roots.push(real)
    }
  }

  /** Resolves a user-supplied path (absolute, or relative to the first root) and checks it. */
  resolve(input: string, purpose: string): string {
    if (typeof input !== 'string' || input.trim() === '' || input.includes('\0')) {
      throw new DesignError('INVALID_PATH', `Invalid ${purpose} path.`)
    }
    const base = this.roots[0] ?? process.cwd()
    const absolute = path.resolve(base, input)
    const real = realpathLenient(absolute)
    if (!this.roots.some((root) => isInside(root, real))) {
      throw new DesignError(
        'PATH_NOT_ALLOWED',
        `The ${purpose} path "${input}" is outside the allowed directories. Allowed: ${this.roots.join(', ')}. `
        + 'Start the server with --allow <dir> or SHOTLUMA_ALLOWED_DIRS to grant access.',
      )
    }
    return real
  }
}

/**
 * Resolves a project-internal relative path (as stored in design.json) and makes
 * sure it cannot escape the project directory, including through symlinks.
 */
export function resolveInsideProject(projectDir: string, relative: string): string {
  if (
    typeof relative !== 'string'
    || relative === ''
    || relative.includes('\0')
    || path.isAbsolute(relative)
    || /^[a-zA-Z]:/.test(relative)
    || relative.split(/[\\/]/).some((part) => part === '..')
  ) {
    throw new DesignError('INVALID_PROJECT_PATH', `Project file reference "${relative}" is not a safe relative path.`)
  }
  const absolute = path.resolve(projectDir, relative)
  const real = realpathLenient(absolute)
  const realProject = realpathLenient(projectDir)
  if (!isInside(realProject, real)) {
    throw new DesignError('INVALID_PROJECT_PATH', `Project file reference "${relative}" resolves outside the project.`)
  }
  return real
}
