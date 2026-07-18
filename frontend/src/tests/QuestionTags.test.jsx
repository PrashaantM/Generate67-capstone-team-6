import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addQuestionTag,
  fetchQuestionTagHistory,
  removeQuestionTag,
} from '../api/client'
import QuestionTags from '../components/questions/QuestionTags'

vi.mock('../api/client', () => ({
  addQuestionTag: vi.fn(),
  removeQuestionTag: vi.fn(),
  fetchQuestionTagHistory: vi.fn(),
}))

beforeEach(() => vi.clearAllMocks())

describe('QuestionTags', () => {
  it('renders existing tags as chips', () => {
    render(
      <QuestionTags
        bankId="7"
        questionId={10}
        tags={['algebra', 'geometry']}
        onTagsChange={vi.fn()}
      />
    )

    expect(screen.getByText('algebra')).toBeInTheDocument()
    expect(screen.getByText('geometry')).toBeInTheDocument()
  })

  it('adds a tag and reports the updated list', async () => {
    const onTagsChange = vi.fn()
    addQuestionTag.mockResolvedValue(['algebra', 'calculus'])

    render(
      <QuestionTags
        bankId="7"
        questionId={10}
        tags={['algebra']}
        onTagsChange={onTagsChange}
      />
    )

    fireEvent.change(screen.getByLabelText('Add tag'), {
      target: { value: 'calculus' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => {
      expect(addQuestionTag).toHaveBeenCalledWith('7', 10, 'calculus')
    })
    await waitFor(() => {
      expect(onTagsChange).toHaveBeenCalledWith(['algebra', 'calculus'])
    })
  })

  it('removes a tag and reports the updated list', async () => {
    const onTagsChange = vi.fn()
    removeQuestionTag.mockResolvedValue([])

    render(
      <QuestionTags
        bankId="7"
        questionId={10}
        tags={['algebra']}
        onTagsChange={onTagsChange}
      />
    )

    fireEvent.click(screen.getByLabelText('Remove tag algebra'))

    await waitFor(() => {
      expect(removeQuestionTag).toHaveBeenCalledWith('7', 10, 'algebra')
    })
    await waitFor(() => {
      expect(onTagsChange).toHaveBeenCalledWith([])
    })
  })

  it('loads and displays tag history on toggle', async () => {
    fetchQuestionTagHistory.mockResolvedValue([
      {
        tag: 'algebra',
        action: 'added',
        changed_by_user_id: 3,
        changed_at: '2026-01-01T00:00:00Z',
      },
    ])

    render(
      <QuestionTags
        bankId="7"
        questionId={10}
        tags={['algebra']}
        onTagsChange={vi.fn()}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'History' }))

    await waitFor(() => {
      expect(fetchQuestionTagHistory).toHaveBeenCalledWith('7', 10)
    })
    expect(await screen.findByText('added')).toBeInTheDocument()
  })

  it('hides add, remove, and history controls when readOnly', () => {
    render(
      <QuestionTags
        bankId="7"
        questionId={10}
        tags={['algebra']}
        onTagsChange={vi.fn()}
        readOnly
      />
    )

    expect(screen.getByText('algebra')).toBeInTheDocument()
    expect(screen.queryByLabelText('Add tag')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Remove tag algebra')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'History' })).not.toBeInTheDocument()
  })
})
