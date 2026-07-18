import { describe, expect, it } from 'vitest'
import { buildRosterStructuralChecks, getMissingRosterColumns, validateRosterRows } from '../utils/csvRosterValidation'

const HEADERS = ['student_number', 'first_name', 'last_name', 'email']

describe('buildRosterStructuralChecks', () => {
  it('passes for a well-formed roster CSV', () => {
    const checks = buildRosterStructuralChecks(HEADERS, 2)
    expect(checks.every((check) => check.ok)).toBe(true)
  })

  it('flags an empty file', () => {
    const checks = buildRosterStructuralChecks(HEADERS, 0)
    expect(checks[0].ok).toBe(false)
  })

  it('flags missing required columns', () => {
    expect(getMissingRosterColumns(['student_number'])).toEqual([
      'first_name', 'last_name', 'email',
    ])
  })
})

describe('validateRosterRows', () => {
  it('has no errors for a valid row', () => {
    const [result] = validateRosterRows([
      { student_number: '12345678', first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' },
    ])
    expect(result.rowNumber).toBe(2)
    expect(result.errors).toEqual([])
  })

  it('flags a malformed student_number and invalid email', () => {
    const [result] = validateRosterRows([
      { student_number: '123', first_name: 'Ada', last_name: 'Lovelace', email: 'not-an-email' },
    ])
    expect(result.errors).toContain('student_number must be an 8-digit number')
    expect(result.errors).toContain('Invalid email address')
  })

  it('flags missing required fields', () => {
    const [result] = validateRosterRows([
      { student_number: '', first_name: '', last_name: 'Lovelace', email: 'ada@example.com' },
    ])
    expect(result.errors).toContain('Missing required field: student_number')
    expect(result.errors).toContain('Missing required field: first_name')
  })

  it('flags duplicate student numbers and emails within the file', () => {
    const rows = validateRosterRows([
      { student_number: '12345678', first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' },
      { student_number: '12345678', first_name: 'Grace', last_name: 'Hopper', email: 'ada@example.com' },
    ])
    expect(rows[1].errors).toContain('Duplicate student_number in CSV file')
    expect(rows[1].errors).toContain('Duplicate email in CSV file')
  })
})
