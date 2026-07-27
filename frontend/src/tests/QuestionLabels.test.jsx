import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  assignQuestionLabel,
  fetchCourseLabels,
  fetchQuestionLabelHistory,
  removeQuestionLabel,
} from '../api/client'
import QuestionLabels from '../components/questions/QuestionLabels'

vi.mock('../api/client', () => ({
  fetchCourseLabels: vi.fn(),
  createQuestionLabel: vi.fn(),
  assignQuestionLabel: vi.fn(),
  removeQuestionLabel: vi.fn(),
  fetchQuestionLabelHistory: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => fallback),
}))

beforeEach(() => {
  vi.clearAllMocks()
  fetchCourseLabels.mockResolvedValue([
    { label_id: 1, name: 'Algebra', color: null },
    { label_id: 2, name: 'Geometry', color: null },
  ])
})

describe('QuestionLabels', () => {
  it('renders existing labels as chips', () => {
    render(
      <QuestionLabels
        courseId="5"
        bankId="7"
        questionId={10}
        labels={[
          { label_id: 1, name: 'Algebra', color: null },
          { label_id: 2, name: 'Geometry', color: null },
        ]}
        onLabelsChange={vi.fn()}
      />
    )

    expect(screen.getByText('Algebra')).toBeInTheDocument()
    expect(screen.getByText('Geometry')).toBeInTheDocument()
  })

  it('adds a label and reports the updated list', async () => {
    const onLabelsChange = vi.fn()
    assignQuestionLabel.mockResolvedValue([
      { label_id: 1, name: 'Algebra', color: null },
      { label_id: 2, name: 'Geometry', color: null },
    ])

    render(
      <QuestionLabels
        courseId="5"
        bankId="7"
        questionId={10}
        labels={[{ label_id: 1, name: 'Algebra', color: null }]}
        onLabelsChange={onLabelsChange}
      />
    )

    fireEvent.focus(screen.getByLabelText('Add label'))
    fireEvent.click(await screen.findByRole('button', { name: 'Geometry' }))

    await waitFor(() => {
      expect(assignQuestionLabel).toHaveBeenCalledWith("7", 10, 2)
    })
    await waitFor(() => {
      expect(onLabelsChange).toHaveBeenCalledWith([
        { label_id: 1, name: 'Algebra', color: null },
        { label_id: 2, name: 'Geometry', color: null },
      ])
    })
  })

  it('removes a label and reports the updated list', async () => {
    const onLabelsChange = vi.fn()
    removeQuestionLabel.mockResolvedValue([])

    render(
      <QuestionLabels
        courseId="5"
        bankId="7"
        questionId={10}
        labels={[{ label_id: 1, name: 'Algebra', color: null }]}
        onLabelsChange={onLabelsChange}
      />
    )

    fireEvent.click(screen.getByLabelText('Remove label Algebra'))

    await waitFor(() => {
      expect(removeQuestionLabel).toHaveBeenCalledWith("7", 10, 1)
    })
    await waitFor(() => {
      expect(onLabelsChange).toHaveBeenCalledWith([])
    })
  })

  it('loads and displays label history on toggle', async () => {
    fetchQuestionLabelHistory.mockResolvedValue([
      {
        label_id: 1,
        label_name_snapshot: 'Algebra',
        action: 'added',
        changed_by_user_id: 3,
        changed_at: '2026-01-01T00:00:00Z',
      },
    ])

    render(
      <QuestionLabels
        courseId="5"
        bankId="7"
        questionId={10}
        labels={[{ label_id: 1, name: 'Algebra', color: null }]}
        onLabelsChange={vi.fn()}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'History' }))

    await waitFor(() => {
      expect(fetchQuestionLabelHistory).toHaveBeenCalledWith("7", 10)
    })
    expect(await screen.findByText('added')).toBeInTheDocument()
  })
})
