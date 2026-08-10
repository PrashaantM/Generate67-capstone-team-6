import { describe, expect, it } from 'vitest'

import rosterSampleRaw from '../assets/roster-import-templates/roster-import-sample.csv?raw'
import { ROSTER_IMPORT_TEMPLATE } from '../utils/rosterImportTemplate'
import { validateRosterRows } from '../utils/csvRosterValidation'

// Guards the actual bytes handed out by the roster importer's sample-file
// button. The file is meant to be imported as-is during a walkthrough, so a
// row the importer would reject is a broken starter file, not a typo.

function parseSample () {
  const lines = rosterSampleRaw.trim().split('\n')
  const headers = lines[0].split(',')
  const rows = lines.slice(1).map((line) => {
    const values = line.split(',')
    return Object.fromEntries(headers.map((header, index) => [header, values[index]]))
  })
  return { headers, rows }
}

describe('roster import sample file', () => {
  it('has the columns the importer requires', () => {
    const { headers } = parseSample()

    expect(headers).toEqual(['student_number', 'first_name', 'last_name', 'email'])
  })

  it('passes roster validation with no rejected rows', () => {
    const { headers, rows } = parseSample()

    const results = validateRosterRows(rows, headers, [])

    results.forEach((result, index) => {
      expect(result.errors, `row ${index + 1}`).toEqual([])
    })
    // Kept deliberately small: every student here is one more row to hand
    // grade in a walkthrough, and the exam carries five manually graded
    // questions.
    expect(results.length).toBe(4)
  })

  it('uses eight-digit student numbers that do not collide with the seeded demo students', () => {
    const { rows } = parseSample()

    const numbers = rows.map((row) => row.student_number)

    numbers.forEach((number) => expect(number).toMatch(/^\d{8}$/))
    expect(new Set(numbers).size).toBe(numbers.length)
    // 900000xx belongs to 07_demo_results_seed.sql, whose students are already
    // wired to seeded results -- importing over them would blur the demo.
    numbers.forEach((number) => expect(number.startsWith('900000')).toBe(false))
  })

  it('downloads under a .csv name with a csv mime type', () => {
    expect(ROSTER_IMPORT_TEMPLATE.downloadFilename).toMatch(/\.csv$/)
    expect(ROSTER_IMPORT_TEMPLATE.downloadMimeType).toBe('text/csv')
    expect(ROSTER_IMPORT_TEMPLATE.downloadContent).toContain('student_number')
  })
})
