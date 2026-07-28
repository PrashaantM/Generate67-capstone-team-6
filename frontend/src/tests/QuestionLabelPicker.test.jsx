import React, { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createQuestionLabel, fetchCourseLabels } from '../api/client'
import QuestionLabelPicker from '../components/questions/QuestionLabelPicker'

vi.mock('../api/client', () => ({
  fetchCourseLabels: vi.fn(),
  createQuestionLabel: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => fallback),
}))

beforeEach(() => vi.clearAllMocks())

function ControlledPicker ({ initial = [] }) {
  const [value, setValue] = useState(initial)
  return <QuestionLabelPicker courseId="5" value={value} onChange={setValue} />
}

describe('QuestionLabelPicker', () => {
  it('loads course labels on mount', async () => {
    fetchCourseLabels.mockResolvedValue([
      { label_id: 1, name: 'Algebra', color: null },
    ])

    render(<ControlledPicker />)

    await waitFor(() => expect(fetchCourseLabels).toHaveBeenCalledWith('5'))

    fireEvent.focus(screen.getByLabelText('Add label'))
    expect(await screen.findByRole('button', { name: 'Algebra' })).toBeInTheDocument()
  })

  it('selects an existing label and shows it as a chip', async () => {
    fetchCourseLabels.mockResolvedValue([
      { label_id: 1, name: 'Algebra', color: null },
    ])

    render(<ControlledPicker />)

    fireEvent.focus(screen.getByLabelText('Add label'))
    fireEvent.click(await screen.findByRole('button', { name: 'Algebra' }))

    expect(screen.getByText('Algebra')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Algebra' })).not.toBeInTheDocument()
  })

  it('removes a selected label', async () => {
    render(<ControlledPicker initial={[{ label_id: 1, name: 'Algebra', color: null }]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Remove label Algebra' }))

    expect(screen.queryByText('Algebra')).not.toBeInTheDocument()
  })

  it('offers to create a label with no existing match', async () => {
    fetchCourseLabels.mockResolvedValue([])

    render(<ControlledPicker />)

    fireEvent.change(screen.getByLabelText('Add label'), {
      target: { value: 'Dynamic Programming' },
    })

    expect(
      await screen.findByRole('button', { name: 'Create "Dynamic Programming"' })
    ).toBeInTheDocument()
  })

  it('creates a new label and automatically selects it', async () => {
    fetchCourseLabels.mockResolvedValue([])
    createQuestionLabel.mockResolvedValue({ label_id: 9, name: 'Dynamic Programming', color: null })

    render(<ControlledPicker />)

    fireEvent.change(screen.getByLabelText('Add label'), {
      target: { value: 'Dynamic Programming' },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Create "Dynamic Programming"' }))

    await waitFor(() => {
      expect(createQuestionLabel).toHaveBeenCalledWith('5', {
        name: 'Dynamic Programming',
        color: expect.stringMatching(/^#[0-9a-f]{6}$/i),
      })
    })
    expect(await screen.findByText('Dynamic Programming')).toBeInTheDocument()
  })

  it('does not offer to create a label that already exists', async () => {
    fetchCourseLabels.mockResolvedValue([
      { label_id: 1, name: 'Algebra', color: null },
    ])

    render(<ControlledPicker />)

    fireEvent.change(screen.getByLabelText('Add label'), {
      target: { value: 'Algebra' },
    })

    expect(await screen.findByRole('button', { name: 'Algebra' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Create "Algebra"' })
    ).not.toBeInTheDocument()
  })
})
