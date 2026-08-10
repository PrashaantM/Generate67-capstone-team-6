import { describe, expect, it } from 'vitest'
import Papa from 'papaparse'

import { buildResultsCsv, needsGenerationColumn } from '../utils/resultsCsvTemplate'

// The results importer resolves a row's variant from variant_label alone only
// while that label is unique across the exam's generations, and ignores the
// value in a manually graded question's column. These build the file that has
// to satisfy both rules, so they are asserted here rather than left to a
// rejected upload to discover.

function makeAnswerKey (variantId, overrides = {}) {
  return {
    variant_id: variantId,
    questions: [
      {
        question_number: 1,
        question_type: 'mc',
        graded_manually: false,
        answer_options: [{ option_label: 'A' }, { option_label: 'B' }, { option_label: 'C' }],
        correct_labels: ['B'],
      },
      {
        question_number: 2,
        question_type: 'ma',
        graded_manually: false,
        answer_options: [{ option_label: 'A' }, { option_label: 'B' }, { option_label: 'C' }],
        correct_labels: ['A', 'C'],
      },
      {
        question_number: 3,
        question_type: 'short_answer',
        graded_manually: true,
        answer_options: [],
        correct_labels: [],
      },
    ],
    ...overrides,
  }
}

const SINGLE_GENERATION = [
  { variant_id: 11, variant_label: '1', generation_id: 5 },
  { variant_id: 12, variant_label: '2', generation_id: 5 },
]

const TWO_GENERATIONS = [
  { variant_id: 11, variant_label: '1', generation_id: 5 },
  { variant_id: 21, variant_label: '1', generation_id: 6 },
]

const STUDENTS = [
  { student_id: 1, student_number: '90010001', first_name: 'Hana', last_name: 'Sato', email: 'hana.sato@example.edu' },
  { student_id: 2, student_number: '90010002', first_name: 'Marcus', last_name: 'Bell', email: 'marcus.bell@example.edu' },
  { student_id: 3, student_number: '90010003', first_name: 'Leila', last_name: 'Haddad', email: 'leila.haddad@example.edu' },
]

function keysFor (variants) {
  return new Map(variants.map((variant) => [variant.variant_id, makeAnswerKey(variant.variant_id)]))
}

function parse (csv) {
  return Papa.parse(csv.trim(), { header: true }).data
}

describe('buildResultsCsv', () => {
  it('omits generation_id while one generation makes variant_label unambiguous', () => {
    const csv = buildResultsCsv({
      variants: SINGLE_GENERATION,
      answerKeys: keysFor(SINGLE_GENERATION),
      students: STUDENTS,
    })

    expect(Papa.parse(csv.trim(), { header: false }).data[0]).toEqual([
      'student_number', 'first_name', 'last_name', 'email', 'variant_label', 'q1', 'q2', 'q3',
    ])
  })

  it('adds generation_id once a repeated label needs one', () => {
    const csv = buildResultsCsv({
      variants: TWO_GENERATIONS,
      answerKeys: keysFor(TWO_GENERATIONS),
      students: STUDENTS,
    })
    const rows = parse(csv)

    expect(Object.keys(rows[0])).toContain('generation_id')
    // Both variants are labelled "1", so the generation is the only thing
    // telling the importer which one the student wrote.
    expect(rows.map((row) => row.generation_id)).toEqual(['5', '6', '5'])
    expect(needsGenerationColumn(TWO_GENERATIONS)).toBe(true)
    expect(needsGenerationColumn(SINGLE_GENERATION)).toBe(false)
  })

  it('writes one row per rostered student and spreads them across variants', () => {
    const csv = buildResultsCsv({
      variants: SINGLE_GENERATION,
      answerKeys: keysFor(SINGLE_GENERATION),
      students: STUDENTS,
    })
    const rows = parse(csv)

    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.student_number)).toEqual(['90010001', '90010002', '90010003'])
    expect(rows.map((row) => row.variant_label)).toEqual(['1', '2', '1'])
  })

  it('leaves every answer blank in template mode', () => {
    const csv = buildResultsCsv({
      variants: SINGLE_GENERATION,
      answerKeys: keysFor(SINGLE_GENERATION),
      students: STUDENTS,
    })

    parse(csv).forEach((row) => {
      expect([row.q1, row.q2, row.q3]).toEqual(['', '', ''])
    })
  })

  it('fills answers in demo mode but keeps the manually graded column empty', () => {
    const csv = buildResultsCsv({
      variants: SINGLE_GENERATION,
      answerKeys: keysFor(SINGLE_GENERATION),
      students: STUDENTS,
      withAnswers: true,
      seed: 42,
    })

    parse(csv).forEach((row) => {
      expect(row.q1).toMatch(/^[ABC]$/)
      // Multiple-answer questions carry every selected letter, space separated.
      expect(row.q2.split(' ').every((label) => 'ABC'.includes(label))).toBe(true)
      // q3 is short answer: the importer ignores anything here and warns, so
      // the demo file must not put a value in it.
      expect(row.q3).toBe('')
    })
  })

  it('produces the same demo file for the same exam every time', () => {
    const args = {
      variants: SINGLE_GENERATION,
      answerKeys: keysFor(SINGLE_GENERATION),
      students: STUDENTS,
      withAnswers: true,
      seed: 7,
    }

    expect(buildResultsCsv(args)).toEqual(buildResultsCsv(args))
  })

  it('gets some answers wrong so the analysis views have a spread', () => {
    const manyStudents = Array.from({ length: 40 }, (_, index) => ({
      student_id: index + 1,
      student_number: String(90010001 + index),
      first_name: 'Student',
      last_name: String(index),
      email: `student${index}@example.edu`,
    }))

    const rows = parse(buildResultsCsv({
      variants: SINGLE_GENERATION,
      answerKeys: keysFor(SINGLE_GENERATION),
      students: manyStudents,
      withAnswers: true,
      seed: 3,
    }))

    const correct = rows.filter((row) => row.q1 === 'B').length
    expect(correct).toBeGreaterThan(0)
    expect(correct).toBeLessThan(rows.length)
  })

  it('falls back to a single sample row when the roster is empty', () => {
    const rows = parse(buildResultsCsv({
      variants: SINGLE_GENERATION,
      answerKeys: keysFor(SINGLE_GENERATION),
      students: [],
    }))

    expect(rows).toHaveLength(1)
    expect(rows[0].student_number).toMatch(/^\d{8}$/)
  })

  it('follows an explicit variant assignment over the round robin', () => {
    const rows = parse(buildResultsCsv({
      variants: SINGLE_GENERATION,
      answerKeys: keysFor(SINGLE_GENERATION),
      students: STUDENTS,
      assignments: new Map([[1, { student_id: 1, variant_id: 12 }]]),
    }))

    expect(rows[0].variant_label).toBe('2')
  })

  it('refuses to build a file for an exam with no variants', () => {
    expect(() => buildResultsCsv({ variants: [], answerKeys: new Map(), students: STUDENTS }))
      .toThrow(/Generate variants/)
  })
})
