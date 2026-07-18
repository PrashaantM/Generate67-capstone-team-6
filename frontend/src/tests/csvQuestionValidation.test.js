import { describe, expect, it } from 'vitest'
import { buildQuestionStructuralChecks, getMissingQuestionColumns, validateQuestionRows } from '../utils/csvQuestionValidation'

const HEADERS = ['prompt', 'option_a', 'option_b', 'correct']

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
      'option_a', 'option_b', 'correct',
    ])
  })
})

describe('validateQuestionRows', () => {
  it('has no errors for a valid row', () => {
    const [result] = validateQuestionRows([
      { prompt: 'What is 2+2?', option_a: '3', option_b: '4', correct: 'B' },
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
})
