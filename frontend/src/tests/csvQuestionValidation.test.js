import { describe, expect, it } from 'vitest'
import {
  buildCsvPreviewQuestions,
  buildCsvRowFromValues,
  buildQuestionStructuralChecks,
  collectCsvLabelNames,
  getDuplicateHeaders,
  getMissingQuestionColumns,
  parseLabelsCell,
  validateQuestionRows,
} from '../utils/csvQuestionValidation'

const HEADERS = ['prompt', 'option_a', 'option_b', 'correct', 'difficulty']

describe('buildQuestionStructuralChecks', () => {
  it('passes for a well-formed question CSV', () => {
    const checks = buildQuestionStructuralChecks(HEADERS, 2)
    expect(checks.every((check) => check.ok)).toBe(true)
  })

  it('flags an empty file', () => {
    const checks = buildQuestionStructuralChecks(HEADERS, 0)
    expect(checks[0].ok).toBe(false)
  })

  it('flags missing required columns', () => {
    expect(getMissingQuestionColumns(['prompt'])).toEqual([
      'option_a', 'option_b', 'correct', 'difficulty',
    ])
  })

  it('is not fooled by header case or whitespace when checking required columns', () => {
    expect(getMissingQuestionColumns(
      [' Prompt ', 'OPTION_A', 'Option_B', 'Correct', 'Difficulty']
    )).toEqual([])
  })

  it('flags duplicate headers case-insensitively, mirroring the backend parser', () => {
    expect(getDuplicateHeaders(['prompt', 'option_a', 'Option_A', 'correct'])).toEqual(['option_a'])
    expect(getDuplicateHeaders(HEADERS)).toEqual([])
  })

  it('marks the structural checks as blocking when headers are duplicated', () => {
    const checks = buildQuestionStructuralChecks(['prompt', 'option_a', 'option_a', 'option_b', 'correct'], 1)
    const duplicateCheck = checks.find((check) => check.message.startsWith('Duplicate'))
    expect(duplicateCheck.ok).toBe(false)
    expect(duplicateCheck.message).toContain('option_a')
  })
})

describe('buildCsvRowFromValues', () => {
  it('keys the row by the raw header text', () => {
    const row = buildCsvRowFromValues(HEADERS, ['Q?', '3', '4', 'B', 'easy'])
    expect(row).toEqual({
      prompt: 'Q?', option_a: '3', option_b: '4', correct: 'B', difficulty: 'easy',
    })
  })

  it('flags rows with more values than headers, mirroring the backend parser', () => {
    const row = buildCsvRowFromValues(HEADERS, ['Q?', '3', '4', 'B', 'easy', 'extra'])
    expect(row.__hasExtraValues).toBe(true)
  })

  it('does not flag rows with a matching or shorter value count', () => {
    const row = buildCsvRowFromValues(HEADERS, ['Q?', '3', '4', 'B'])
    expect(row.__hasExtraValues).toBeUndefined()
  })
})

describe('validateQuestionRows', () => {
  it('has no errors for a valid row', () => {
    const [result] = validateQuestionRows([
      { prompt: 'What is 2+2?', option_a: '3', option_b: '4', correct: 'B', difficulty: 'easy' },
    ])
    expect(result.rowNumber).toBe(2)
    expect(result.errors).toEqual([])
  })

  it('flags a missing prompt and missing correct answer', () => {
    const [result] = validateQuestionRows([
      { prompt: '', option_a: '3', option_b: '4', correct: '' },
    ])
    expect(result.errors).toContain('Missing required field: prompt')
    expect(result.errors).toContain('Missing correct answer')
  })

  it('flags a correct answer that does not match any option', () => {
    const [result] = validateQuestionRows([
      { prompt: 'Q?', option_a: '3', option_b: '4', correct: 'Z' },
    ])
    expect(result.errors).toContain('Correct answer Z does not match any option')
  })

  it('flags duplicate correct answers', () => {
    const [result] = validateQuestionRows([
      { prompt: 'Q?', option_a: '3', option_b: '4', correct: 'A,A' },
    ])
    expect(result.errors).toContain('correct must not contain duplicate answers')
  })

  it('flags an invalid difficulty and status', () => {
    const [result] = validateQuestionRows([
      { prompt: 'Q?', option_a: '3', option_b: '4', correct: 'A', difficulty: 'impossible', status: 'unknown' },
    ])
    expect(result.errors).toContain('difficulty must be easy, medium, or hard')
    expect(result.errors).toContain('status must be draft, active, or archived')
  })

  // The following cases prove that a row the preview shows as valid will
  // not immediately fail the backend's structural CSV rules (question_csv.py).

  it('rejects a row where option_c is skipped but option_d is present, matching the backend contiguity rule', () => {
    const headers = ['prompt', 'option_a', 'option_b', 'option_d', 'correct']
    const rows = [
      buildCsvRowFromValues(headers, ['Q?', 'first', 'second', 'fourth', 'A']),
    ]
    const [result] = validateQuestionRows(rows, headers)
    expect(result.errors).toContain(
      'Answer option columns must be contiguous without blank or missing columns'
    )
  })

  it('accepts contiguous option columns with a gap at the end (no trailing options)', () => {
    const headers = ['prompt', 'option_a', 'option_b', 'option_c', 'correct', 'difficulty']
    const rows = [
      buildCsvRowFromValues(headers, ['Q?', 'first', 'second', 'third', 'C', 'easy']),
    ]
    const [result] = validateQuestionRows(rows, headers)
    expect(result.errors).toEqual([])
  })

  it('flags duplicate answer-option text', () => {
    const headers = ['prompt', 'option_a', 'option_b', 'option_c', 'correct']
    const rows = [
      buildCsvRowFromValues(headers, ['Q?', 'Paris', 'London', 'paris', 'A']),
    ]
    const [result] = validateQuestionRows(rows, headers)
    expect(result.errors).toContain('Answer options must not contain duplicate text')
  })

  it('flags rows with more values than the header row', () => {
    const headers = ['prompt', 'option_a', 'option_b', 'correct']
    const rows = [
      buildCsvRowFromValues(headers, ['Q?', '3', '4', 'A', 'unexpected extra value']),
    ]
    const [result] = validateQuestionRows(rows, headers)
    expect(result.errors).toContain('Row contains more values than the CSV header')
  })

  it('reads required fields correctly regardless of header case/whitespace', () => {
    const headers = [' Prompt ', 'OPTION_A', 'Option_B', 'Correct', 'Difficulty']
    const rows = [
      buildCsvRowFromValues(headers, ['Q?', '3', '4', 'B', 'easy']),
    ]
    const [result] = validateQuestionRows(rows, headers)
    expect(result.errors).toEqual([])
  })
})

describe('parseLabelsCell', () => {
  it('trims, drops blanks, and dedups case-insensitively keeping first-seen casing', () => {
    expect(parseLabelsCell(' Algebra ; algebra ;Geometry;;')).toEqual(['Algebra', 'Geometry'])
  })
})

describe('collectCsvLabelNames', () => {
  it('collects distinct label names across rows from the labels column', () => {
    const headers = ['prompt', 'labels']
    const rows = [
      buildCsvRowFromValues(headers, ['Q1?', 'Algebra;Geometry']),
      buildCsvRowFromValues(headers, ['Q2?', 'algebra;Trig']),
    ]
    expect(collectCsvLabelNames(headers, rows)).toEqual(['Algebra', 'Geometry', 'Trig'])
  })

  it('returns an empty list when there is no labels column', () => {
    expect(collectCsvLabelNames(HEADERS, [])).toEqual([])
  })
})

describe('buildCsvPreviewQuestions', () => {
  it('maps a valid row into the shared preview-row shape with a read-only difficulty', () => {
    const headers = ['prompt', 'option_a', 'option_b', 'correct', 'difficulty', 'labels']
    const rows = [
      buildCsvRowFromValues(headers, ['What is 2+2?', '3', '4', 'B', 'easy', 'Arithmetic']),
    ]
    const rowResults = validateQuestionRows(rows, headers)

    const [question] = buildCsvPreviewQuestions(headers, rows, rowResults)

    expect(question).toEqual({
      row: 2,
      questionText: 'What is 2+2?',
      questionType: 'mc',
      options: [{ label: 'A', text: '3' }, { label: 'B', text: '4' }],
      correctLabels: ['B'],
      difficulty: 'easy',
      labels: ['Arithmetic'],
      issues: [],
      warnings: [],
    })
  })

  it('still derives options/correctLabels for an invalid row, driven by issues from rowResults', () => {
    const headers = ['prompt', 'option_a', 'option_b', 'correct', 'difficulty']
    const rows = [
      buildCsvRowFromValues(headers, ['Q?', '3', '4', 'Z', 'easy']),
    ]
    const rowResults = validateQuestionRows(rows, headers)

    const [question] = buildCsvPreviewQuestions(headers, rows, rowResults)

    expect(question.options).toEqual([{ label: 'A', text: '3' }, { label: 'B', text: '4' }])
    expect(question.issues).toContain('Correct answer Z does not match any option')
  })
})
