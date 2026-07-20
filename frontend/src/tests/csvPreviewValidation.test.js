import { describe, expect, it } from 'vitest'
import { validateCsvPreview } from '../utils/csvPreviewValidation'

const VALID_HEADERS = ['student_number', 'first_name', 'last_name', 'email', 'variant_label', 'q1', 'q2']

describe('validateCsvPreview', () => {
  it('passes all checks for a well-formed CSV', () => {
    const checks = validateCsvPreview(VALID_HEADERS, 2)
    expect(checks.every(check => check.ok)).toBe(true)
  })

  it('flags an empty file', () => {
    const checks = validateCsvPreview(VALID_HEADERS, 0)
    expect(checks[0].ok).toBe(false)
    expect(checks[0].message).toMatch(/No data rows/)
  })

  it('flags missing required columns', () => {
    const checks = validateCsvPreview(['student_number', 'q1'], 3)
    const columnCheck = checks.find(check => check.message.includes('required column'))
    expect(columnCheck.ok).toBe(false)
    expect(columnCheck.message).toContain('first_name')
    expect(columnCheck.message).toContain('variant_label')
  })

  it('flags a missing question column', () => {
    const checks = validateCsvPreview(
      ['student_number', 'first_name', 'last_name', 'email', 'variant_label'],
      2
    )
    const questionCheck = checks.find(check => check.message.includes('question column'))
    expect(questionCheck.ok).toBe(false)
  })

  it('explains when a label-only import is supported', () => {
    const checks = validateCsvPreview(VALID_HEADERS, 2)
    expect(checks.at(-1).message).toMatch(/unique across generations/)
  })

  it('explains generation and unique variant identifiers', () => {
    const generationChecks = validateCsvPreview(
      [...VALID_HEADERS, 'generation_id'],
      2
    )
    const variantChecks = validateCsvPreview(
      [...VALID_HEADERS, 'variant_id'],
      2
    )

    expect(generationChecks.at(-1).message).toMatch(/generation_id and variant_label/)
    expect(variantChecks.at(-1).message).toMatch(/variant_id uniquely identifies/)
  })
})
