import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import useQuestionFilters from '../hooks/useQuestionFilters'

const questions = [
  {
    question_id: 1,
    question_text: 'What is a loop?',
    difficulty: 'easy',
    topic: 'loops',
    learning_outcome: 'Understand iteration',
  },
  {
    question_id: 2,
    question_text: 'What is recursion?',
    difficulty: 'medium',
    topic: 'recursion',
    learning_outcome: 'Understand recursion',
  },
  {
    question_id: 3,
    question_text: 'What is a binary tree?',
    difficulty: 'hard',
    topic: 'trees',
    learning_outcome: null,
  },
]

describe('useQuestionFilters', () => {
  it('returns all questions and derived facets when no filters are set', () => {
    const { result } = renderHook(() => useQuestionFilters(questions))

    expect(result.current.filteredQuestions).toHaveLength(3)
    expect(result.current.hasActiveFilters).toBe(false)
    expect(result.current.facets.difficulties).toEqual(['easy', 'hard', 'medium'])
    expect(result.current.facets.topics).toEqual(['loops', 'recursion', 'trees'])
    expect(result.current.facets.learningOutcomes).toEqual([
      'Understand iteration',
      'Understand recursion',
    ])
  })

  it('filters by case-insensitive search text', () => {
    const { result } = renderHook(() => useQuestionFilters(questions))

    act(() => {
      result.current.updateFilter('search', 'BINARY')
    })

    expect(result.current.filteredQuestions).toEqual([questions[2]])
    expect(result.current.hasActiveFilters).toBe(true)
  })

  it('filters by difficulty', () => {
    const { result } = renderHook(() => useQuestionFilters(questions))

    act(() => {
      result.current.updateFilter('difficulty', 'medium')
    })

    expect(result.current.filteredQuestions).toEqual([questions[1]])
  })

  it('filters by topic', () => {
    const { result } = renderHook(() => useQuestionFilters(questions))

    act(() => {
      result.current.updateFilter('topic', 'trees')
    })

    expect(result.current.filteredQuestions).toEqual([questions[2]])
  })

  it('filters by learning outcome', () => {
    const { result } = renderHook(() => useQuestionFilters(questions))

    act(() => {
      result.current.updateFilter('learningOutcome', 'Understand recursion')
    })

    expect(result.current.filteredQuestions).toEqual([questions[1]])
  })

  it('combines multiple filters', () => {
    const { result } = renderHook(() => useQuestionFilters(questions))

    act(() => {
      result.current.updateFilter('search', 'what is')
      result.current.updateFilter('difficulty', 'hard')
    })

    expect(result.current.filteredQuestions).toEqual([questions[2]])
  })

  it('resets all filters', () => {
    const { result } = renderHook(() => useQuestionFilters(questions))

    act(() => {
      result.current.updateFilter('search', 'binary')
      result.current.updateFilter('difficulty', 'hard')
    })

    expect(result.current.filteredQuestions).toHaveLength(1)

    act(() => {
      result.current.resetFilters()
    })

    expect(result.current.filteredQuestions).toHaveLength(3)
    expect(result.current.hasActiveFilters).toBe(false)
  })
})
