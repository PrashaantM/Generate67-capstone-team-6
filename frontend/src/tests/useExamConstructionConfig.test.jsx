import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  fetchExamConstructionConfig: vi.fn(),
  saveExamConstructionConfig: vi.fn(),
}))

import { fetchExamConstructionConfig, saveExamConstructionConfig } from '../api/client'
import useExamConstructionConfig from '../hooks/useExamConstructionConfig'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useExamConstructionConfig', () => {
  it('loads existing construction config from the backend', async () => {
    fetchExamConstructionConfig.mockResolvedValue({
      data: {
        number_of_versions: 3,
        questions_per_exam: 12,
        shuffle_questions: false,
        shuffle_answers: true,
        difficulty_distribution: { easy: 4, medium: 6, hard: 2 },
      },
    })

    const { result } = renderHook(() => useExamConstructionConfig('5'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.config).toEqual({
      number_of_versions: 3,
      questions_per_exam: 12,
      shuffle_questions: false,
      shuffle_answers: true,
      difficulty_distribution: { easy: 4, medium: 6, hard: 2 },
    })
  })

  it('falls back to defaults when no config exists yet (404)', async () => {
    fetchExamConstructionConfig.mockRejectedValue({ response: { status: 404 } })

    const { result } = renderHook(() => useExamConstructionConfig('5'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.config.number_of_versions).toBe(1)
    expect(result.current.config.questions_per_exam).toBe(10)
    expect(result.current.error).toBe('')
  })

  it('surfaces an error for non-404 failures', async () => {
    fetchExamConstructionConfig.mockRejectedValue({ response: { status: 500 } })

    const { result } = renderHook(() => useExamConstructionConfig('5'))

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.error).toBe('Unable to load exam construction settings.')
  })

  it('updates individual fields', async () => {
    fetchExamConstructionConfig.mockRejectedValue({ response: { status: 404 } })

    const { result } = renderHook(() => useExamConstructionConfig('5'))
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => {
      result.current.updateField('number_of_versions', 4)
    })

    expect(result.current.config.number_of_versions).toBe(4)
  })

  it('updates and clamps questions per exam', async () => {
    fetchExamConstructionConfig.mockRejectedValue({ response: { status: 404 } })

    const { result } = renderHook(() => useExamConstructionConfig('5'))
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => {
      result.current.updateQuestionsPerExam('0')
    })

    expect(result.current.config.questions_per_exam).toBe(1)
  })

  it('updates and clamps a difficulty distribution level', async () => {
    fetchExamConstructionConfig.mockRejectedValue({ response: { status: 404 } })

    const { result } = renderHook(() => useExamConstructionConfig('5'))
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => {
      result.current.updateDistribution('easy', '-5')
    })

    expect(result.current.config.difficulty_distribution.easy).toBe(0)
  })

  it('persists the current config to the backend', async () => {
    fetchExamConstructionConfig.mockRejectedValue({ response: { status: 404 } })
    saveExamConstructionConfig.mockResolvedValue({ data: {} })

    const { result } = renderHook(() => useExamConstructionConfig('5'))
    await waitFor(() => expect(result.current.loading).toBe(false))

    act(() => {
      result.current.updateField('number_of_versions', 2)
    })

    await act(async () => {
      await result.current.persistConfig()
    })

    expect(saveExamConstructionConfig).toHaveBeenCalledWith(
      '5',
      expect.objectContaining({ number_of_versions: 2 })
    )
  })
})
