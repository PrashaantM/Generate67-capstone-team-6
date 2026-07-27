import { describe, expect, it } from 'vitest'
import { MAX_NAME_LENGTH, validateDisplayName } from './nameValidation'

describe('display name validation', () => {
  it('accepts common punctuation within the length limit', () => {
    expect(validateDisplayName("BIO 101 - Lab (A&B)", 'Course name')).toBe('')
  })

  it('rejects blank, overly long, and unsupported-symbol names', () => {
    expect(validateDisplayName('   ', 'Exam title')).toMatch(/required/)
    expect(validateDisplayName('A'.repeat(MAX_NAME_LENGTH + 1), 'Exam title')).toMatch(/24/)
    expect(validateDisplayName('Exam<>Name', 'Exam title')).toMatch(/common punctuation/)
  })
})
