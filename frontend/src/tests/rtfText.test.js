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
})
