import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fetchVariants,
  generateVariants,
  regenerateVariants,
  fetchVariantDetail,
  fetchVariantAnswerKey,
} from '../api/variants'
import { fetchExamConstructionConfig } from '../api/client'
import ExamVariantPanel from '../components/exams/ExamVariantPanel'

vi.mock('../api/variants', () => ({
  fetchVariants: vi.fn(),
  generateVariants: vi.fn(),
  regenerateVariants: vi.fn(),
  fetchVariantDetail: vi.fn(),
  fetchVariantAnswerKey: vi.fn(),
}))

vi.mock('../api/client', () => ({
  fetchExamConstructionConfig: vi.fn(),
}))

const VARIANT_A = {
  variant_id: 1,
  exam_id: 5,
  variant_label: '1',
  status: 'generated',
  generated_at: '2026-07-01T00:00:00Z',
}

const VARIANT_B = {
  variant_id: 2,
  exam_id: 5,
  variant_label: '2',
  status: 'generated',
  generated_at: '2026-07-01T00:00:00Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchVariants.mockResolvedValue([])
  fetchExamConstructionConfig.mockResolvedValue({
    data: {
      exam_id: 5,
      number_of_versions: 2,
      questions_per_exam: 10,
      shuffle_questions: true,
      shuffle_answers: true,
      difficulty_distribution: {
        easy: 3,
        medium: 5,
        hard: 2,
      },
      updated_at: '2026-07-05T10:00:00',
    },
  })
  generateVariants.mockResolvedValue({ variants: [VARIANT_A] })
  regenerateVariants.mockResolvedValue({ variants: [VARIANT_A] })
  fetchVariantDetail.mockResolvedValue({
    variant_id: 1,
    exam_id: 5,
    variant_label: '1',
    status: 'generated',
    generated_at: '2026-07-01T00:00:00Z',
    exam_title: 'Midterm',
    instructions: 'Answer all.',
    questions: [
      {
        question_number: 1,
        question_text: 'What is a loop?',
        answer_options: [
          { option_label: 'A', option_text: 'A control structure' },
          { option_label: 'B', option_text: 'A variable' },
        ],
      },
    ],
  })
  fetchVariantAnswerKey.mockResolvedValue({
    variant_id: 1,
    exam_id: 5,
    variant_label: '1',
    status: 'generated',
    generated_at: '2026-07-01T00:00:00Z',
    exam_title: 'Midterm',
    is_valid: true,
    issue_count: 0,
    issues: [],
    questions: [
      {
        question_number: 1,
        question_text: 'What is a loop?',
        correct_labels: ['A'],
        correct_options: [
          { option_label: 'A', option_text: 'A control structure' },
        ],
        is_valid: true,
      },
    ],
  })
})

describe('ExamVariantPanel', () => {
  it('hides generate button for draft exams', () => {
    render(<ExamVariantPanel examId="5" examStatus="draft" />)
    expect(screen.getByText(/Finalize this exam before generating variants/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate Variants' })).not.toBeInTheDocument()
    expect(fetchVariants).not.toHaveBeenCalled()
    expect(fetchExamConstructionConfig).not.toHaveBeenCalled()
  })

  it('shows generate button for finalized exams with empty list', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    expect(await screen.findByRole('button', { name: 'Generate Variants' })).toBeInTheDocument()
    expect(screen.getByText('No variants generated yet.')).toBeInTheDocument()
    expect(
      screen.getByText(/Manual editing of question order or answer labels is not supported in MVP/i)
    ).toBeInTheDocument()
  })

  it('opens generate modal with saved count input and strategy radios', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')

    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    expect(screen.getByRole('dialog', { name: 'Generate Variants' })).toBeInTheDocument()
    expect(screen.getByLabelText('Number of Variants')).toHaveValue(2)
    expect(screen.getByRole('radio', { name: 'Shuffle questions and answers' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Shuffle questions only' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Shuffle answers only' })).toBeInTheDocument()
  })

  it('uses saved construction config for default variant generation', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    await waitFor(() => {
      expect(generateVariants).toHaveBeenCalledWith('5', { count: 2, strategy: 'both' })
    })
  })

  it('falls back to default generation settings if construction config fails to load', async () => {
    fetchExamConstructionConfig.mockRejectedValueOnce(new Error('Config unavailable'))

    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')

    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    expect(screen.getByLabelText('Number of Variants')).toHaveValue(1)
    expect(screen.getByRole('radio', { name: 'Shuffle questions and answers' })).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    await waitFor(() => {
      expect(generateVariants).toHaveBeenCalledWith('5', { count: 1, strategy: 'both' })
    })
  })

  it('uses saved shuffle settings for generation strategy', async () => {
    fetchExamConstructionConfig.mockResolvedValueOnce({
      data: {
        exam_id: 5,
        number_of_versions: 4,
        questions_per_exam: 10,
        shuffle_questions: true,
        shuffle_answers: false,
        difficulty_distribution: {},
        updated_at: '2026-07-05T10:00:00',
      },
    })

    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    expect(screen.getByLabelText('Number of Variants')).toHaveValue(4)
    expect(screen.getByRole('radio', { name: 'Shuffle questions only' })).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    await waitFor(() => {
      expect(generateVariants).toHaveBeenCalledWith('5', { count: 4, strategy: 'questions' })
    })
  })

  it('validates count before generate submit', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')
    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))

    fireEvent.change(screen.getByLabelText('Number of Variants'), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(await screen.findByText('Count must be between 1 and 100.')).toBeInTheDocument()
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

  it('shows regenerate confirmation with current variant count prefilled', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A, VARIANT_B])
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('1')

    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))
    const dialog = screen.getByRole('dialog', { name: 'Regenerate Variants?' })

    expect(within(dialog).getByLabelText('Number of Variants')).toHaveValue(2)
    expect(within(dialog).getByRole('radio', { name: 'Shuffle questions and answers' })).toBeChecked()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Regenerate' }))

    await waitFor(() => {
      expect(regenerateVariants).toHaveBeenCalledWith('5', { count: 2, strategy: 'both' })
    })
  })

  it('submits selected regenerate count and strategy', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('1')

    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))
    const dialog = screen.getByRole('dialog', { name: 'Regenerate Variants?' })

    expect(within(dialog).getByLabelText('Number of Variants')).toHaveValue(1)
    fireEvent.change(within(dialog).getByLabelText('Number of Variants'), {
      target: { value: '3' },
    })
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Shuffle questions only' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Regenerate' }))

    await waitFor(() => {
      expect(regenerateVariants).toHaveBeenCalledWith('5', { count: 3, strategy: 'questions' })
    })
  })

  it('reuses last generation strategy when reopening regenerate', async () => {
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('No variants generated yet.')

    fireEvent.click(screen.getByRole('button', { name: 'Generate Variants' }))
    fireEvent.change(screen.getByLabelText('Number of Variants'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Shuffle answers only' }))
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))
    await screen.findByText('Generated 1 variant(s).')

    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))
    const dialog = screen.getByRole('dialog', { name: 'Regenerate Variants?' })
    expect(within(dialog).getByRole('radio', { name: 'Shuffle answers only' })).toBeChecked()
  })

  it('shows load error when variant fetch fails', async () => {
    fetchVariants.mockRejectedValueOnce({
      response: { data: { detail: 'Exam not found' } },
    })
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    expect(await screen.findByText('Exam not found')).toBeInTheDocument()
  })

  it('opens variant preview with shuffled questions and options', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('1')

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    await waitFor(() => {
      expect(fetchVariantDetail).toHaveBeenCalledWith('5', 1)
    })
    expect(await screen.findByText('Midterm — Version 1')).toBeInTheDocument()
    expect(screen.getByText('What is a loop?')).toBeInTheDocument()
    expect(screen.getByText('A. A control structure')).toBeInTheDocument()
  })

  it('shows preview error when detail fetch fails', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    fetchVariantDetail.mockRejectedValueOnce({
      response: { data: { detail: 'Variant not found' } },
    })
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('1')

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('Variant not found')).toBeInTheDocument()
  })


  it('opens answer key modal and shows valid validation state', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('1')

    fireEvent.click(screen.getByRole('button', { name: 'Answer Key' }))

    await waitFor(() => {
      expect(fetchVariantAnswerKey).toHaveBeenCalledWith('5', 1)
    })
    expect(await screen.findByText('Midterm — Version 1')).toBeInTheDocument()
    expect(screen.getByText('Answer key is valid.')).toBeInTheDocument()
    expect(screen.getByText(/Correct label:/)).toBeInTheDocument()
    expect(screen.getByText(/Selected label/)).toBeInTheDocument()
    expect(screen.getByText(/Mapped option text:/)).toBeInTheDocument()
    expect(screen.getByText(/A control structure/)).toBeInTheDocument()
  })

  it('shows answer key validation issues', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    fetchVariantAnswerKey.mockResolvedValueOnce({
      variant_id: 1,
      exam_id: 5,
      variant_label: '1',
      status: 'generated',
      generated_at: '2026-07-01T00:00:00Z',
      exam_title: 'Midterm',
      is_valid: false,
      issue_count: 1,
      issues: [
        {
          question_number: 1,
          issue: 'No correct answer is mapped for this variant question.',
        },
      ],
      questions: [
        {
          question_number: 1,
          question_text: 'What is a loop?',
          correct_labels: [],
          correct_options: [],
          is_valid: false,
        },
      ],
    })

    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('1')

    fireEvent.click(screen.getByRole('button', { name: 'Answer Key' }))

    expect(await screen.findByText('Answer key has 1 issue(s).')).toBeInTheDocument()
    expect(
      screen.getByText('Q1: No correct answer is mapped for this variant question.')
    ).toBeInTheDocument()
    expect(screen.getByText(/Missing/)).toBeInTheDocument()
  })

  it('shows answer key load error when answer key fetch fails', async () => {
    fetchVariants.mockResolvedValueOnce([VARIANT_A])
    fetchVariantAnswerKey.mockRejectedValueOnce({
      response: { data: { detail: 'Variant has no questions' } },
    })

    render(<ExamVariantPanel examId="5" examStatus="finalized" />)
    await screen.findByText('1')

    fireEvent.click(screen.getByRole('button', { name: 'Answer Key' }))

    expect(await screen.findByText('Variant has no questions')).toBeInTheDocument()
  })

})
