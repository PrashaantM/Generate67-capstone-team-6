import { describe, expect, it } from 'vitest'
import { detectImportFormat } from '../utils/importFormat'

// Mirrors backend/tests/test_detect_import_format.py and the fixtures under
// backend/tests/fixtures/txt_format_tricky_tests/ (inlined here since the
// frontend and backend containers don't share a filesystem). Priority when
// more than one format's signal is present: Blackboard, then AIKEN, then
// Respondus, then "unknown" if none matched at all.

describe('detectImportFormat', () => {
  it('detects Blackboard when a line starts with a known type code and a tab', () => {
    expect(detectImportFormat('MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n')).toBe('blackboard')
  })

  it('detects Blackboard even when preceded by blank lines', () => {
    expect(detectImportFormat('\n\nTF\tThe sky is blue.\ttrue\n')).toBe('blackboard')
  })

  it('detects AIKEN for standard question-text-first content', () => {
    expect(detectImportFormat('What is 2+2?\nA. 3\nB. 4\nANSWER: B\n')).toBe('aiken')
  })

  it('returns unknown for an empty file', () => {
    // No signal for any format at all -- ambiguous, not a silent AIKEN guess.
    expect(detectImportFormat('')).toBe('unknown')
  })

  it('returns unknown when a line has a known-looking prefix but no tab at all', () => {
    expect(detectImportFormat('MC just prose with no tab\n')).toBe('unknown')
  })

  it('returns unknown when the code before the tab is not an exact known type code', () => {
    expect(detectImportFormat('Mc\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n')).toBe('unknown')
  })

  it('detects Respondus when a line starts with a number and a period', () => {
    expect(detectImportFormat('1. What is 2+2?\nA. 3\n*B. 4\n')).toBe('respondus')
  })

  it('detects Respondus when a line starts with a number and a parenthesis', () => {
    expect(detectImportFormat('1) What is 2+2?\nA) 3\n*B) 4\n')).toBe('respondus')
  })

  it('detects Respondus even when preceded by blank lines', () => {
    expect(detectImportFormat('\n\n1. What is 2+2?\nA. 3\n*B. 4\n')).toBe('respondus')
  })

  it('detects AIKEN when a number has no space after the period', () => {
    expect(detectImportFormat('1.What is 2+2?\nA. 3\nB. 4\nANSWER: A\n')).toBe('aiken')
  })

  describe('tricky .txt format detection cases', () => {
    it('tricky 1: a stray TAB inside a Respondus option line is not taken by Blackboard', () => {
      // The stray TAB sits at the end of "*b. Merge Sort\t", not at the
      // START of a line immediately after a known type code, so it must
      // not trigger the Blackboard signal.
      const text = [
        'Type: MR',
        '1) Which of the following are sorting algorithms?',
        'a. Binary Search',
        '*b. Merge Sort\t',
        '*c. Quick Sort',
        'd. Hash Table',
        '',
        '2) Who determined the exact speed of light?',
        'a. Einstein',
        '*b. Michelson',
        'c. Edison',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('respondus')
    })

    it('tricky 2: a Respondus Answers: list header is not taken by AIKEN', () => {
      const text = [
        '1) Who determined the exact speed of light?',
        'a. Albert Einstein',
        'b. Albert Michelson',
        'c. Thomas Edison',
        '',
        '2) A stack uses which ordering?',
        'a. LIFO',
        'b. FIFO',
        '',
        'Answers:',
        '1. B',
        '2. A',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('respondus')
    })

    it('tricky 3: Respondus feedback prose mentioning "answer" is not taken by AIKEN', () => {
      // "@ No. The correct answer is Albert Michelson." contains the word
      // "answer" but doesn't start with "ANSWER:", so it must not trigger
      // the AIKEN signal.
      const text = [
        '1) Who determined the exact speed of light?',
        '@ No. The correct answer is Albert Michelson.',
        'a. Albert Einstein',
        '*b. Albert Michelson',
        'c. Thomas Edison',
        '',
        '2) A stack uses which ordering?',
        '*a. LIFO',
        'b. FIFO',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('respondus')
    })

    it('tricky 4: AIKEN with "Answers:" typo (instead of "ANSWER:") is unknown, not respondus', () => {
      const text = [
        'Who determined the exact speed of light?',
        'A. Albert Einstein',
        'B. Albert Michelson',
        'C. Thomas Edison',
        'Answers: B',
        '',
        'A stack uses which ordering?',
        'A. LIFO',
        'B. FIFO',
        'Answers: A',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('unknown')
    })

    it('tricky 5: AIKEN with numbered questions is not taken by Respondus', () => {
      // The author numbered their AIKEN questions ("1.", "2."), which also
      // matches the Respondus numbered-question signal. AIKEN's "ANSWER:"
      // lines must win regardless, since AIKEN is checked before Respondus.
      const text = [
        '1. Who determined the exact speed of light?',
        'A. Albert Einstein',
        'B. Albert Michelson',
        'C. Thomas Edison',
        'ANSWER: B',
        '',
        '2. A stack uses which ordering?',
        'A. LIFO',
        'B. FIFO',
        'ANSWER: A',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('aiken')
    })

    it('tricky 6: Blackboard with spaces instead of TABs is unknown', () => {
      const text = [
        'MC   Which city is the capital of France?   Paris   correct   London   incorrect',
        'TF   The earth is flat.   false',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('unknown')
    })

    it('tricky 7: bare Respondus with no markers at all is still detected', () => {
      // No Type:/Title:/Answers:/starred options -- the only signal is the
      // numbered question line itself, which must be enough on its own.
      const text = [
        '1) Who determined the exact speed of light?',
        'a. Albert Einstein',
        'b. Albert Michelson',
        '',
        '2) A stack uses which ordering?',
        'a. LIFO',
        'b. FIFO',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('respondus')
    })

    it('tricky 8: ambiguous content with no markers at all is unknown', () => {
      const text = [
        'Who determined the exact speed of light?',
        'A. Albert Einstein',
        'B. Albert Michelson',
        'C. Thomas Edison',
        '',
        'A stack uses which ordering?',
        'A. LIFO',
        'B. FIFO',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('unknown')
    })

    it('tricky 9: valid Blackboard is detected', () => {
      const text = [
        'MC\tWhich city is the capital of France?\tParis\tcorrect\tLondon\tincorrect',
        'TF\tThe earth is flat.\tfalse',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('blackboard')
    })

    it('tricky 10: AIKEN with numeric-but-unnumbered wording is detected, not Respondus', () => {
      // "7 wonders..." / "100 meters..." start with digits but no "." or
      // ")" immediately after, so they must not be mistaken for Respondus
      // numbered question lines. The ANSWER: lines correctly resolve this
      // to AIKEN.
      const text = [
        '7 wonders of the world include which of these?',
        'A. The Great Wall',
        'B. The Colosseum',
        'ANSWER: A',
        '',
        '100 meters equals how many centimeters?',
        'A. 1000',
        'B. 10000',
        'ANSWER: B',
        '',
      ].join('\n')
      expect(detectImportFormat(text)).toBe('aiken')
    })
  })

  it('still detects the format when the text starts with a UTF-8 BOM', () => {
    // Blob.text()/File.text() and String.trim() (used per-line here) both
    // already strip a leading U+FEFF on their own, but this confirms it
    // end to end rather than relying on that not changing.
    const bom = '﻿'
    expect(detectImportFormat(`${bom}MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n`)).toBe('blackboard')
    expect(detectImportFormat(`${bom}What is 2+2?\nA. 3\nB. 4\nANSWER: B\n`)).toBe('aiken')
  })
})
