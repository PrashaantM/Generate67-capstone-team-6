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
  getBackendErrorMessage,
  linkExamQuestionPool,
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
  linkExamQuestionPool.mockResolvedValue({ data: {} })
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
  it('creates default construction settings before loading pool availability', async () => {
    fetchExamConstructionConfig.mockResolvedValueOnce({
      data: {
        exam_id: 5,
        number_of_versions: 1,
        questions_per_exam: 0,
        shuffle_questions: true,
        shuffle_answers: true,
        shuffle_strategy: 'both',
        randomization_seed: null,
        difficulty_distribution: {},
      },
    })
    saveExamConstructionConfig.mockResolvedValueOnce({
      data: {
        number_of_versions: 1,
        questions_per_exam: 10,
        shuffle_questions: true,
        shuffle_answers: true,
        shuffle_strategy: 'both',
        randomization_seed: null,
        difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
      },
    })

    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={vi.fn()}
      />
    )

    expect(await screen.findByRole('heading', { name: 'Pool Availability' })).toBeInTheDocument()
    expect(saveExamConstructionConfig).toHaveBeenCalledWith('5', {
      number_of_versions: 1,
      questions_per_exam: 10,
      shuffle_questions: true,
      shuffle_answers: true,
      shuffle_strategy: 'both',
      randomization_seed: null,
      difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
    })
    expect(saveExamConstructionConfig.mock.invocationCallOrder[0])
      .toBeLessThan(fetchPoolAvailability.mock.invocationCallOrder[0])
  })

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

    expect(difficultySection.compareDocumentPosition(poolsSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(poolsSection.compareDocumentPosition(availabilitySection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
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

  it('explains how to resolve an insufficient difficulty distribution', async () => {
    fetchPoolAvailability.mockResolvedValueOnce({
      data: {
        ...baseAvailability,
        is_valid: false,
        available_by_difficulty: { easy: 8, medium: 8, hard: 1 },
        errors: [
          'Insufficient questions for difficulty distribution: need 1 more hard',
        ],
      },
    })

    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={vi.fn()}
      />
    )

    expect(await screen.findByText(/Not enough questions/i)).toHaveTextContent(
      'Not enough questions: need 1 more hard. Reduce this count in Generation Configuration or link banks with more hard questions.'
    )
    expect(screen.queryByText(/Insufficient questions for difficulty distribution/i)).not.toBeInTheDocument()
  })

  it('keeps difficulty shortage feedback in Pool Availability instead of the page alert', async () => {
    const shortage = 'Insufficient questions for difficulty distribution: need 6 more easy, need 1 more hard'
    const onError = vi.fn()
    fetchPoolAvailability.mockResolvedValue({
      data: {
        ...baseAvailability,
        is_valid: false,
        errors: [shortage],
      },
    })
    previewExamSelection.mockRejectedValueOnce(new Error(shortage))
    getBackendErrorMessage.mockReturnValueOnce(shortage)

    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={onError}
      />
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Preview selection' }))

    expect(await screen.findByText(/Not enough questions: need 6 more easy and 1 more hard/i)).toHaveTextContent(
      'Reduce these counts in Generation Configuration or link banks with more easy and hard questions.'
    )
    await waitFor(() => {
      expect(fetchPoolAvailability.mock.calls.length).toBeGreaterThanOrEqual(2)
    })
    expect(onError).not.toHaveBeenCalledWith(shortage)
  })

  it('refreshes pool availability immediately after linking a bank', async () => {
    const refreshedAvailability = {
      ...baseAvailability,
      linked_pools: [
        ...baseAvailability.linked_pools,
        { pool_id: 2, bank_id: 4, bank_name: 'Bank B' },
      ],
      total_available: 29,
      available_by_difficulty: { easy: 8, medium: 8, hard: 13 },
    }
    fetchExamQuestionPools
      .mockResolvedValueOnce({
        data: [{ pool_id: 1, bank_id: 3, bank_name: 'Bank A' }],
      })
      .mockResolvedValueOnce({
        data: [
          { pool_id: 1, bank_id: 3, bank_name: 'Bank A' },
          { pool_id: 2, bank_id: 4, bank_name: 'Bank B' },
        ],
      })
    fetchPoolAvailability
      .mockResolvedValueOnce({ data: baseAvailability })
      .mockResolvedValueOnce({ data: refreshedAvailability })

    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={vi.fn()}
      />
    )

    fireEvent.change(await screen.findByLabelText('Add question bank'), {
      target: { value: '4' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Link bank' }))

    await waitFor(() => {
      expect(linkExamQuestionPool).toHaveBeenCalledWith('5', { bank_id: 4 })
      expect(fetchPoolAvailability).toHaveBeenCalledTimes(2)
    })
    const availabilitySection = screen.getByRole('heading', { name: 'Pool Availability' }).closest('section')
    expect(availabilitySection).toHaveTextContent('13questions')
    expect(screen.getByText('Bank B')).toBeInTheDocument()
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
