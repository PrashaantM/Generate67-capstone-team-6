import { describe, expect, it } from 'vitest'
import {
  buildRosterStructuralChecks,
  getDuplicateHeaders,
  getMissingRosterColumns,
  validateRosterRows,
} from '../utils/csvRosterValidation'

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

  it('is not fooled by header case or whitespace when checking required columns', () => {
    expect(getMissingRosterColumns([' Student_Number ', 'FIRST_NAME', 'Last_Name', 'EMAIL'])).toEqual([])
  })

  it('flags duplicate headers case-insensitively, mirroring the backend parser', () => {
    expect(getDuplicateHeaders(['student_number', 'first_name', 'last_name', 'email', 'Email'])).toEqual(['email'])
    expect(getDuplicateHeaders(HEADERS)).toEqual([])
  })

  it('flags duplicate headers that differ only by whitespace, mirroring the backend parser', () => {
    expect(getDuplicateHeaders(['student_number', 'first_name', 'last_name', ' email', 'EMAIL '])).toEqual(['email'])
  })

  it('does not flag two blank headers as duplicates, since that is already covered by the missing column check', () => {
    expect(getDuplicateHeaders(['student_number', 'first_name', 'last_name', '', ''])).toEqual([])

    const checks = buildRosterStructuralChecks(['student_number', 'first_name', 'last_name', '', ''], 1)
    expect(checks.some((check) => check.message.startsWith('Duplicate'))).toBe(false)
    expect(checks.some((check) => check.message === 'Missing required column(s): email.')).toBe(true)
  })

  it('marks the structural checks as blocking when headers are duplicated', () => {
    const checks = buildRosterStructuralChecks(['student_number', 'first_name', 'last_name', 'email', 'EMAIL'], 1)
    const duplicateCheck = checks.find((check) => check.message.startsWith('Duplicate'))
    expect(duplicateCheck.ok).toBe(false)
    expect(duplicateCheck.message).toContain('email')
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

  it('reads required fields correctly regardless of header case/whitespace', () => {
    const headers = [' Student_Number ', 'FIRST_NAME', 'Last_Name', 'EMAIL']
    const [result] = validateRosterRows([
      { ' Student_Number ': '12345678', FIRST_NAME: 'Ada', Last_Name: 'Lovelace', EMAIL: 'ada@example.com' },
    ], headers)
    expect(result.errors).toEqual([])
  })

  it('flags a malformed student_number and invalid email when headers use mixed case', () => {
    const headers = ['Student_Number', 'First_Name', 'Last_Name', 'Email']
    const [result] = validateRosterRows([
      { Student_Number: '123', First_Name: 'Ada', Last_Name: 'Lovelace', Email: 'not-an-email' },
    ], headers)
    expect(result.errors).toContain('student_number must be an 8-digit number')
    expect(result.errors).toContain('Invalid email address')
  })

  it('flags duplicate student numbers and emails when headers use mixed case', () => {
    const headers = ['STUDENT_NUMBER', 'FIRST_NAME', 'LAST_NAME', 'EMAIL']
    const rows = validateRosterRows([
      { STUDENT_NUMBER: '12345678', FIRST_NAME: 'Ada', LAST_NAME: 'Lovelace', EMAIL: 'ada@example.com' },
      { STUDENT_NUMBER: '12345678', FIRST_NAME: 'Grace', LAST_NAME: 'Hopper', EMAIL: 'ada@example.com' },
    ], headers)
    expect(rows[1].errors).toContain('Duplicate student_number in CSV file')
    expect(rows[1].errors).toContain('Duplicate email in CSV file')
  })
})
