import { describe, expect, it } from 'vitest'

import { formatCorrectAnswerLabel } from '../components/questions/correctAnswerLabels'

describe('formatCorrectAnswerLabel', () => {
  it('reports when no correct option is selected', () => {
    expect(formatCorrectAnswerLabel([])).toBe('Correct answer: none selected')
    expect(formatCorrectAnswerLabel()).toBe('Correct answer: none selected')
  })

  it('formats a single correct option as Correct answer: B', () => {
    expect(formatCorrectAnswerLabel([1])).toBe('Correct answer: B')
  })

  it('formats multiple correct options in letter order', () => {
    expect(formatCorrectAnswerLabel([2, 0])).toBe('Correct answers: A, C')
  })
})
