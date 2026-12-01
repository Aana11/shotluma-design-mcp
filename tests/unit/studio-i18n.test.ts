import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ART_DIRECTIONS, COMPOSITIONS, PRESENTATIONS } from '../../src/art/catalog.js'
import { SCREEN_DISPLAY_GUIDE } from '../../src/presentation/screen-display.js'
import { ZH } from '../../src/studio/ui/i18n.js'
import { ROOT } from '../helpers.js'

describe('Studio Chinese UI', () => {
  it('has a Chinese translation for every UI string', () => {
    const source = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'ui', 'app.ts'), 'utf8')
    const keys = [...source.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]!.split("\\'").join("'"))
    expect(keys.length).toBeGreaterThan(100)
    const missing = [...new Set(keys)].filter((key) => !(key in ZH))
    expect(missing).toEqual([])
  })

  it('has Chinese texts for the whole catalog and every screen display mode', () => {
    for (const spec of Object.values(ART_DIRECTIONS)) expect(Boolean(spec.ideaZh && spec.goodForZh.length > 0 && spec.nameZh)).toBe(true)
    for (const spec of Object.values(COMPOSITIONS)) expect(Boolean(spec.structureZh && spec.nameZh)).toBe(true)
    for (const spec of Object.values(PRESENTATIONS)) expect(Boolean(spec.howZh && spec.nameZh)).toBe(true)
    for (const mode of Object.values(SCREEN_DISPLAY_GUIDE.modes)) expect(Boolean(mode.nameZh && mode.plainZh)).toBe(true)
  })
})
