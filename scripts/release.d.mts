// Types for the pure helpers of scripts/release.mjs (used by tests/unit/release-script.test.ts).
export function nextVersion(current: string, bump: string, preid?: string): string
export function isNewer(a: string, b: string): boolean
export function promoteChangelog(text: string, version: string, date: string): { text: string; moved: boolean }
