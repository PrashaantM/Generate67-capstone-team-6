import { describe, expect, it } from 'vitest'
import { rtfToPlainText } from '../utils/rtfText'

describe('rtfToPlainText', () => {
  it('strips control words and font table groups, keeping plain text', () => {
    const rtf = (
      '{\\rtf1\\ansi\\deff0' +
      '{\\fonttbl{\\f0 Arial;}}' +
      '\\f0\\fs24 1. What is 2+2?\\par ' +
      'A. 3\\par ' +
      '*B. 4\\par' +
      '}'
    )
    const text = rtfToPlainText(rtf)

    expect(text).toContain('1. What is 2+2?')
    expect(text).toContain('A. 3')
    expect(text).toContain('*B. 4')
    expect(text).not.toContain('\\par')
    expect(text).not.toContain('fonttbl')
    expect(text).not.toContain('Arial')
  })

  it('converts \\par and \\line to newlines and \\tab to a tab', () => {
    const rtf = '{\\rtf1 one\\par two\\line three\\tab four}'
    const text = rtfToPlainText(rtf)

    expect(text).toBe('one\ntwo\nthree\tfour')
  })

  it('decodes \\\'hh hex escapes', () => {
    const rtf = "{\\rtf1 caf\\'e9}"
    const text = rtfToPlainText(rtf)

    expect(text).toBe('café')
  })

  it('skips a group explicitly marked ignorable with \\*', () => {
    const rtf = '{\\rtf1 visible {\\*\\generic hidden text} still visible}'
    const text = rtfToPlainText(rtf)

    expect(text).not.toContain('hidden text')
    expect(text).toContain('visible')
    expect(text).toContain('still visible')
  })

  it('decodes a \\u escape to the actual Unicode character', () => {
    // 8216 is U+2018, LEFT SINGLE QUOTATION MARK. The default \ucN is 1,
    // so the "?" right after it is the non-Unicode-reader substitute and
    // must be skipped, not leaked into the output.
    const rtf = "{\\rtf1 \\u8216?left quote}"
    const text = rtfToPlainText(rtf)

    expect(text).toBe('‘left quote')
  })

  it('skips a \\\'hh hex substitute following \\u, not just a plain character', () => {
    // Real Respondus/Word RTF exports commonly pair \u with a \'hh
    // fallback rather than a single literal character.
    const rtf = "{\\rtf1 \\uc1\\u8216\\'93left quote}"
    const text = rtfToPlainText(rtf)

    expect(text).toBe('‘left quote')
  })

  it('honors \\uc0 (no substitute character to skip)', () => {
    const rtf = '{\\rtf1 \\uc0\\u8216Hello\\u8217World}'
    const text = rtfToPlainText(rtf)

    expect(text).toBe('‘Hello’World')
  })

  it('converts a negative \\u parameter back to its code point above U+7FFF', () => {
    // RTF represents code points above 32767 as signed 16-bit values.
    const rtf = '{\\rtf1 \\uc0\\u-5536}' // 60000 - 65536
    const text = rtfToPlainText(rtf)

    expect(text.charCodeAt(0)).toBe(60000)
  })

  it('scopes \\ucN to its group, restoring the outer value on }', () => {
    const rtf = '{\\rtf1 {\\uc0\\u8216}\\u8217X}'
    const text = rtfToPlainText(rtf)

    // Inside the nested group, \\uc0 means no substitute to skip. Once
    // that group closes, \\ucN reverts to the outer (default 1) value, so
    // the "X" after the second \\u is treated as its substitute and skipped.
    expect(text).toBe('‘’')
  })
})
