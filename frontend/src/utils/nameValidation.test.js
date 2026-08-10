import { describe, expect, it } from 'vitest'
import { MAX_NAME_LENGTH, checkDisplayName, findDisallowedCharacters, validateDisplayName } from './nameValidation'

describe('display name validation', () => {
  it('accepts common punctuation within the length limit', () => {
    expect(validateDisplayName("BIO 101 - Lab (A&B)", 'Course name')).toBe('')
  })

  it('rejects blank, overly long, and unsupported-symbol names', () => {
    expect(validateDisplayName('   ', 'Exam title')).toMatch(/required/)
    expect(validateDisplayName('A'.repeat(MAX_NAME_LENGTH + 1), 'Exam title')).toMatch(/100/)
    expect(validateDisplayName('CS 101/102 #2 10%', 'Exam title')).toBe('')
    expect(validateDisplayName('Exam<>Name', 'Exam title')).toBe('Remove these characters from exam title: < >')
  })

  it('rejects a leading underscore, matching backend/app/name_validation.py', () => {
    // Regression test: the backend used to accept this (Python's \w
    // includes `_`) even though this frontend check always rejected it —
    // see backend/tests/test_name_validation.py for the mirrored case.
    // An embedded/trailing underscore is unaffected on either side.
    expect(validateDisplayName('_Leading Underscore', 'Exam title')).toMatch(/start with a letter or number/)
    expect(validateDisplayName('Embedded_Underscore', 'Exam title')).toBe('')
  })

  it('reports only the characters actually used, deduplicated in reading order', () => {
    // The bug this replaced listed every legal symbol instead, leaving the
    // instructor to diff their own title against it.
    expect(findDisallowedCharacters('Midterm ^&*() Exam')).toEqual(['^', '*'])
    expect(findDisallowedCharacters('A*B*C!')).toEqual(['*', '!'])
    expect(findDisallowedCharacters("BIO 101 - Lab (A&B)")).toEqual([])
  })

  it('separates an unusable character from an unusable first character', () => {
    expect(checkDisplayName('Midterm ^&*() Exam')).toEqual({
      code: 'disallowed_characters',
      characters: ['^', '*'],
    })
    // Every character here is legal; only its position is not.
    expect(checkDisplayName('(Draft) Midterm')).toEqual({ code: 'bad_first_character' })
    expect(checkDisplayName('Midterm (Draft)')).toEqual({ code: 'ok' })
  })
})
