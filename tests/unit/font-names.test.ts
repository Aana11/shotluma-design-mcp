import { describe, expect, it } from 'vitest'
import { fontNameMatches } from '../../src/renderer/renderer.js'

describe('font name matching across platforms', () => {
  it('accepts the names platforms report for a requested family', () => {
    expect(fontNameMatches('PingFang SC', 'PingFang SC')).toBe(true)
    expect(fontNameMatches('PingFangSC-Semibold', 'PingFang SC')).toBe(true)
    expect(fontNameMatches('PingFangSC-Regular', 'PingFang SC')).toBe(true)
    expect(fontNameMatches('Segoe UI Semibold', 'Segoe UI')).toBe(true)
    expect(fontNameMatches('HiraginoSans-W6', 'Hiragino Sans')).toBe(true)
    expect(fontNameMatches('Microsoft YaHei UI', 'Microsoft YaHei')).toBe(true)
    expect(fontNameMatches('NotoSansCJKsc-Bold', 'Noto Sans CJK SC')).toBe(true)
    expect(fontNameMatches('Arial-BoldItalicMT'.replace('MT', ''), 'Arial')).toBe(true)
  })

  it('accepts localized family names reported by macOS/Windows (seen on macOS CI)', () => {
    expect(fontNameMatches('蘋方-簡', 'PingFang SC')).toBe(true)
    expect(fontNameMatches('苹方-简', 'PingFang SC')).toBe(true)
    expect(fontNameMatches('蘋方-簡', 'PingFang TC')).toBe(false)
    expect(fontNameMatches('ヒラギノ角ゴシック', 'Hiragino Sans')).toBe(true)
    expect(fontNameMatches('微软雅黑', 'Microsoft YaHei')).toBe(true)
  })

  it('rejects different families that share a prefix', () => {
    expect(fontNameMatches('ArialRoundedMTBold', 'Arial')).toBe(false)
    expect(fontNameMatches('Helvetica Neue', 'Helvetica')).toBe(true) // space-separated variant, as before
    expect(fontNameMatches('HelveticaNeue-Bold', 'Helvetica')).toBe(false)
    expect(fontNameMatches('DejaVu Sans', 'Definitely Not Installed Font')).toBe(false)
    expect(fontNameMatches('Times', 'Ti')).toBe(false)
  })
})
