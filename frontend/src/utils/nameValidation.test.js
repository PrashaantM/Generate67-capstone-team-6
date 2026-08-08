import { describe, expect, it } from 'vitest'
import { MAX_NAME_LENGTH, validateDisplayName } from './nameValidation'

describe('display name validation', () => {
  it('accepts common punctuation within the length limit', () => {
    expect(validateDisplayName("BIO 101 - Lab (A&B)", 'Course name')).toBe('')
  })

  it('rejects blank, overly long, and unsupported-symbol names', () => {
    expect(validateDisplayName('   ', 'Exam title')).toMatch(/required/)
    expect(validateDisplayName('A'.repeat(MAX_NAME_LENGTH + 1), 'Exam title')).toMatch(/100/)
    expect(validateDisplayName('CS 101/102 #2 10%', 'Exam title')).toBe('')
    expect(validateDisplayName('Exam<>Name', 'Exam title')).toMatch(/common punctuation/)
  })

  it('rejects a leading underscore, matching backend/app/name_validation.py', () => {
    // Regression test: the backend used to accept this (Python's \w
    // includes `_`) even though this frontend check always rejected it —
    // see backend/tests/test_name_validation.py for the mirrored case.
    // An embedded/trailing underscore is unaffected on either side.
    expect(validateDisplayName('_Leading Underscore', 'Exam title')).toMatch(/common punctuation/)
    expect(validateDisplayName('Embedded_Underscore', 'Exam title')).toBe('')
  })
})
