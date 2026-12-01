import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isNewer, nextVersion, promoteChangelog } from '../../scripts/release.mjs'
import { ROOT } from '../helpers.js'

describe('release script: next version', () => {
  it.each([
    ['0.4.0', 'patch', '0.4.1'],
    ['0.4.0', 'minor', '0.5.0'],
    ['0.4.0', 'major', '1.0.0'],
    ['0.4.0', 'prerelease', '0.4.1-beta.0'],
    ['0.4.1-beta.0', 'prerelease', '0.4.1-beta.1'],
    ['0.4.1-beta.3', 'patch', '0.4.1'],
    ['0.5.0-beta.1', 'minor', '0.5.0'],
    ['0.5.1-beta.1', 'minor', '0.6.0'],
    ['1.0.0-beta.1', 'major', '1.0.0'],
    ['0.4.0', '0.4.7', '0.4.7'],
  ])('%s + %s = %s', (current, bump, expected) => {
    expect(nextVersion(current, bump)).toBe(expected)
  })

  it('rejects unknown release types', () => {
    expect(() => nextVersion('0.4.0', 'latest')).toThrow(/unknown release type/)
  })

  it('orders versions like SemVer', () => {
    expect(isNewer('0.4.1', '0.4.0')).toBe(true)
    expect(isNewer('0.4.1', '0.4.1-beta.2')).toBe(true)
    expect(isNewer('0.4.1-beta.10', '0.4.1-beta.9')).toBe(true)
    expect(isNewer('0.4.0', '0.4.0')).toBe(false)
    expect(isNewer('0.3.9', '0.4.0')).toBe(false)
  })
})

describe('release script: CHANGELOG', () => {
  const sample = [
    '# Changelog',
    '',
    '## [Unreleased]',
    '',
    '### Fixed',
    '- something',
    '',
    '## [0.4.0] - 2026-12-01',
    '',
    '- older',
    '',
    '[Unreleased]: https://github.com/o/r/compare/v0.4.0...HEAD',
    '[0.4.0]: https://github.com/o/r/compare/v0.3.0...v0.4.0',
    '',
  ].join('\n')

  it('moves [Unreleased] entries into the new version and updates the compare links', () => {
    const { text, moved } = promoteChangelog(sample, '0.4.1', '2026-12-02')
    expect(moved).toBe(true)
    expect(text).toContain('## [Unreleased]\n\n## [0.4.1] - 2026-12-02\n\n### Fixed\n- something\n\n## [0.4.0] - 2026-12-01')
    expect(text).toContain('[Unreleased]: https://github.com/o/r/compare/v0.4.1...HEAD\n[0.4.1]: https://github.com/o/r/compare/v0.4.0...v0.4.1\n[0.4.0]:')
  })

  it('refuses to release with an empty [Unreleased]', () => {
    const empty = sample.replace('### Fixed\n- something\n\n', '')
    expect(() => promoteChangelog(empty, '0.4.1', '2026-12-02')).toThrow(/empty/)
  })

  it('accepts a section written by hand when [Unreleased] is empty', () => {
    const empty = sample.replace('### Fixed\n- something\n\n', '')
    expect(promoteChangelog(empty, '0.4.0', '2026-12-02')).toEqual({ text: empty, moved: false })
  })

  it('works on the real CHANGELOG format', () => {
    const real = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')
    const withEntry = real.replace('## [Unreleased]\n', '## [Unreleased]\n\n### Fixed\n- test entry\n')
    const { text } = promoteChangelog(withEntry, '9.9.9', '2026-12-02')
    expect(text).toMatch(/## \[Unreleased\]\n\n## \[9\.9\.9\] - 2026-12-02\n\n### Fixed\n- test entry\n\n## \[/)
    expect(text).toMatch(/^\[9\.9\.9\]: \S+\/compare\/v\d+\.\d+\.\d+\.\.\.v9\.9\.9$/m)
  })
})

describe('CI and release workflows', () => {
  const workflow = (name: string) => fs.readFileSync(path.join(ROOT, '.github', 'workflows', name), 'utf8')

  it('everyday CI is one lightweight Ubuntu job without browsers or a build', () => {
    const ci = workflow('ci.yml')
    expect(ci).not.toMatch(/matrix|playwright|npm run build|check-package|workflow_call/)
    for (const script of ['typecheck', 'check:version', 'check:plugin', 'test:unit']) expect(ci).toContain(`npm run ${script}`)
    expect(ci).toMatch(/cancel-in-progress: true/)
  })

  it('a release runs the full matrix once, on the tagged SHA, before anything is published', () => {
    const release = workflow('release.yml')
    expect(release.match(/uses: \.\/\.github\/workflows\/full-ci\.yml/g)).toHaveLength(1)
    expect(release).not.toMatch(/workflows\/ci\.yml/)
    expect(release).toMatch(/ref: \$\{\{ needs\.resolve\.outputs\.sha \}\}/)
    expect(release).toMatch(/publish-npm:[\s\S]*?needs: \[resolve, full-ci\]/)
    expect(release).toMatch(/verify-npm:[\s\S]*?needs: \[resolve, full-ci, publish-npm\]/)
    expect(release).toMatch(/github-release:[\s\S]*?needs: \[resolve, verify-npm\]/)
    expect(release).toMatch(/channels:[\s\S]*?needs: \[resolve, github-release\]/)
    expect(release).toMatch(/mcp-registry:[\s\S]*?needs: \[resolve, verify-npm\]/)
    // Nothing waits for the MCP Registry.
    expect(release).not.toMatch(/needs: \[[^\]]*mcp-registry/)
  })

  it('every full-CI checkout uses the requested commit', () => {
    const full = workflow('full-ci.yml')
    const refs = [...full.matchAll(/actions\/checkout@v4\n\s+with:\n\s+ref: (.+)/g)].map((match) => match[1])
    expect(refs).toEqual(['${{ inputs.ref || github.sha }}', '${{ needs.build.outputs.sha }}'])
    expect(full.match(/actions\/checkout@v4/g)).toHaveLength(2)
    expect(full.match(/npm run build/g)).toHaveLength(1)
  })
})
