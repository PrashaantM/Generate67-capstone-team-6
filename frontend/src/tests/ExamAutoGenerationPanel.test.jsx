import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  autoGenerateExamQuestions: vi.fn(),
  bulkAttachExamQuestions: vi.fn(),
  deleteExamQuestion: vi.fn(),
  fetchExamConstructionConfig: vi.fn(),
  fetchExamQuestionPools: vi.fn(),
  fetchPoolAvailability: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
  linkExamQuestionPool: vi.fn(),
  previewExamSelection: vi.fn(),
  saveExamConstructionConfig: vi.fn(),
  unlinkExamQuestionPool: vi.fn(),
  updateExam: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchOfferingBanks: vi.fn(),
}))

import {
  autoGenerateExamQuestions,
  fetchExamConstructionConfig,
  fetchExamQuestionPools,
  fetchPoolAvailability,
  previewExamSelection,
  saveExamConstructionConfig,
  updateExam,
} from '../api/client'
import { fetchOfferingBanks } from '../api/question_bank'
import ExamAutoGenerationPanel from '../components/exams/ExamAutoGenerationPanel'
import { validateDistribution } from '../components/exams/autoGenerationUtils'

const baseAvailability = {
  exam_id: 5,
  questions_per_exam: 10,
  difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
  linked_pools: [{ pool_id: 1, bank_id: 3, bank_name: 'Bank A' }],
  total_available: 20,
  available_by_difficulty: { easy: 8, medium: 8, hard: 4 },
  required_by_difficulty: { easy: 3, medium: 5, hard: 2 },
  is_valid: true,
  warnings: [],
  errors: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchExamConstructionConfig.mockResolvedValue({
    data: {
      number_of_versions: 1,
      questions_per_exam: 10,
      shuffle_questions: true,
      shuffle_answers: true,
      shuffle_strategy: 'questions',
      randomization_seed: '0123456789abcdef',
      difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
    },
  })
  fetchExamQuestionPools.mockResolvedValue({
    data: [{ pool_id: 1, bank_id: 3, bank_name: 'Bank A', created_at: '2026-07-11T00:00:00Z' }],
  })
  fetchOfferingBanks.mockResolvedValue([{ bank_id: 4, bank_name: 'Bank B' }])
  fetchPoolAvailability.mockResolvedValue({ data: baseAvailability })
  saveExamConstructionConfig.mockResolvedValue({ data: {} })
  autoGenerateExamQuestions.mockResolvedValue({
    data: { total_marks: 18 },
  })
  updateExam.mockResolvedValue({ data: {} })
  previewExamSelection.mockResolvedValue({
    data: {
      is_valid: true,
      total_questions: 10,
      total_marks: 18,
      questions_by_difficulty: { easy: 3, medium: 5, hard: 2 },
      available_by_difficulty: baseAvailability.available_by_difficulty,
      required_by_difficulty: baseAvailability.required_by_difficulty,
      sample_questions: [],
      warnings: [],
      errors: [],
    },
  })
})

describe('autoGenerationUtils', () => {
  it('requires distribution total to match questions per exam', () => {
    expect(validateDistribution(10, { easy: 3, medium: 5, hard: 2 })).toEqual([])
    expect(validateDistribution(10, { easy: 3, medium: 3, hard: 2 })).toContain(
      'Difficulty counts must add up to 10 (currently 8).'
    )
  })
})

describe('ExamAutoGenerationPanel', () => {
  it('renders auto-generation sections and validates distribution inline', async () => {
    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        offeringId={7}
        availableQuestions={[
          {
            question_id: 11,
            bank_id: 3,
            bank_name: 'Bank A',
            question_text: 'Sample question',
            difficulty: 'easy',
            option_count: 4,
          },
        ]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={vi.fn()}
      />
    )

    expect(await screen.findByRole('region', { name: 'Difficulty Distribution' })).toBeInTheDocument()
    expect(screen.getByText('Question Pools')).toBeInTheDocument()
    expect(screen.getByText('Select Mandatory Questions')).toBeInTheDocument()

    fireEvent.change(document.getElementById('distribution-easy'), {
      target: { value: '1' },
    })

    await waitFor(() => {
      expect(
        screen.getByText('Difficulty counts must add up to 10 (currently 8).')
      ).toBeInTheDocument()
    })
  })

  it('places difficulty, marks, and generation actions before mandatory questions', async () => {
    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        offeringId={7}
        availableQuestions={[
          {
            question_id: 12,
            bank_id: 3,
            bank_name: 'Bank A',
            question_text: 'Unclassified question',
            difficulty: null,
            option_count: 4,
          },
        ]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={vi.fn()}
      />
    )

    const availabilityHeading = await screen.findByText('Pool Availability')
    const marksHeading = screen.getByText('Marks by Difficulty')
    const difficultySection = screen.getByRole('region', { name: 'Difficulty Distribution' })
    const poolsHeading = screen.getByText('Question Pools')
    const mandatoryHeading = screen.getByText('Select Mandatory Questions')
    const actions = screen.getByRole('button', { name: 'Generate exam draft' }).parentElement
    const availabilitySection = availabilityHeading.closest('section')
    const marksSection = marksHeading.closest('section')
    const poolsSection = poolsHeading.closest('section')
    const mandatorySection = mandatoryHeading.closest('section')

    expect(availabilitySection.compareDocumentPosition(difficultySection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(marksHeading.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(marksSection).toBe(difficultySection)
    expect(actions.compareDocumentPosition(mandatorySection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(availabilitySection).toHaveTextContent(
      'Banks available to link: 0 easy · 0 medium · 0 hard · 1 mixed'
    )
    expect(screen.getByText('unclassified questions')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Bank B (Mixed)' })).toBeInTheDocument()
    expect(poolsSection).toHaveTextContent('Mixed bank')
  })

  it('opens preview modal when preview selection succeeds', async () => {
    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        offeringId={7}
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={vi.fn()}
      />
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Preview selection' }))

    await waitFor(() => {
      expect(saveExamConstructionConfig).toHaveBeenCalledWith('5', {
        number_of_versions: 1,
        questions_per_exam: 10,
        shuffle_questions: true,
        shuffle_answers: true,
        shuffle_strategy: 'questions',
        randomization_seed: '0123456789abcdef',
        difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
      })
      expect(previewExamSelection).toHaveBeenCalled()
      expect(screen.getByText('Generation Preview')).toBeInTheDocument()
    })
  })

  it('preserves randomization settings when generating an exam', async () => {
    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        offeringId={7}
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={vi.fn()}
      />
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Generate exam draft' }))

    await waitFor(() => {
      expect(saveExamConstructionConfig).toHaveBeenCalledWith(
        '5',
        expect.objectContaining({
          shuffle_strategy: 'questions',
          randomization_seed: '0123456789abcdef',
        })
      )
      expect(autoGenerateExamQuestions).toHaveBeenCalled()
    })
  })

  it('shows the configure notice for the current missing construction config message', async () => {
    fetchExamConstructionConfig.mockResolvedValue({
      data: {
        number_of_versions: 1,
        questions_per_exam: 10,
        shuffle_questions: true,
        shuffle_answers: true,
        shuffle_strategy: 'both',
        randomization_seed: null,
        difficulty_distribution: {
          easy: 3,
          medium: 5,
          hard: 2,
        },
      },
    })

    fetchExamQuestionPools.mockResolvedValue({
      data: [],
    })

    fetchPoolAvailability.mockRejectedValue({
      response: {
        data: {
          detail:
            'Please select the difficulty distribution for the exam you want to auto-generate',
        },
      },
    })

    const onError = vi.fn()
    const onConfigureParameters = vi.fn()

    render(
      <ExamAutoGenerationPanel
        examId={5}
        courseId={1}
        offeringId={7}
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={onError}
        onConfigureParameters={onConfigureParameters}
      />
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Exam format needs to be configured',
      })
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Configure Exam Parameters',
      })
    ).toBeInTheDocument()

    expect(onError).not.toHaveBeenCalledWith(
      'Please select the difficulty distribution for the exam you want to auto-generate'
    )
  })

  it('links to Manage Question Banks when no banks are available for the offering', async () => {
    fetchExamQuestionPools.mockResolvedValue({ data: [] })
    fetchOfferingBanks.mockResolvedValue([])

    render(
      <MemoryRouter>
        <ExamAutoGenerationPanel
          examId="5"
          courseId={1}
          offeringId={7}
          availableQuestions={[]}
          attachedQuestions={[]}
          onGenerated={vi.fn()}
          onError={vi.fn()}
        />
      </MemoryRouter>
    )

    const link = await screen.findByRole('link', { name: 'Manage Question Banks' })
    expect(link).toHaveAttribute('href', '/courses/1/banks?offeringId=7')
  })
})
