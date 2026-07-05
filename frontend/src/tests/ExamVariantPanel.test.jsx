import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fetchVariants,
  generateVariants,
  regenerateVariants,
} from '../api/variants'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'

vi.mock('../api/variants', () => ({
  fetchVariants: vi.fn(),
  generateVariants: vi.fn(),
  regenerateVariants: vi.fn(),
}))

const VARIANT_A = {
  variant_id: 1,
  exam_id: 5,
  variant_label: 'A',
  status: 'generated',
  generated_at: '2026-07-01T00:00:00Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchVariants.mockResolvedValue([])
  generateVariants.mockResolvedValue({ variants: [VARIANT_A] })
  regenerateVariants.mockResolvedValue({ variants: [VARIANT_A] })
})

describe('ExamVariantPanel', () => {
  it('hides generate button for draft exams', () => {
    render(<ExamVariantPanel examId="5" examStatus="draft" />)
    expect(screen.getByText(/Finalize this exam before generating variants/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate Variants' })).not.toBeInTheDocument()
    expect(fetchVariants).not.toHaveBeenCalled()
  })

  it('shows generate button for finalized exams with empty list', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    expect(await screen.findByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
    expect(screen.getByText('No variants generated yet.')).toBeInTheDocument()
  })

  it('opens generate modal with count input and strategy radios', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')

    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    expect(screen.getByRole('dialog', { name: 'Generate Variants' })).toBeInTheDocument()
    expect(screen.getByLabelText('Number of Variants')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Shuffle questions and answers' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Shuffle questions only' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Shuffle answers only' })).toBeInTheDocument()
  })

  it('validates count before generate submit', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    fireEvent.change(screen.getByLabelText('Number of Variants'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByText('Count must be between 1 and 26.')).toBeInTheDocument()
    expect(generateVariants).not.toHaveBeenCalled()
  })

  it('generates variants from modal', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    fireEvent.change(screen.getByLabelText('Number of Variants'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Shuffle questions only' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    await waitFor(() => {
      expect(generateVariants).toHaveBeenCalledWith('5', { count: 1, strategy: 'questions' })
    })
    expect(await screen.findByText('Generated 1 variant(s).')).toBeInTheDocument()
  })

  it('shows regenerate confirmation modal before patch', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('A')

    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))
    const dialog = screen.getByRole('dialog', { name: 'Regenerate Variants?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Regenerate' }))

    await waitFor(() => {
      expect(regenerateVariants).toHaveBeenCalledWith('5', { count: 2, strategy: 'both' })
    })
  })

  it('shows load error when variant fetch fails', async () => {
    fetchVariants.mockRejectedValueOnce({
      response: { data: { detail: 'Exam not found' } },
    })
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    expect(await screen.findByText('Exam not found')).toBeInTheDocument()
  })
})
