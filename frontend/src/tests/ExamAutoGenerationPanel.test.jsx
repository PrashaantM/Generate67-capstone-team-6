import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  it('automatically saves starting defaults and refreshes availability', async () => {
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

    expect(await screen.findByText(/Question Availability updates automatically/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check Question Availability' })).not.toBeInTheDocument()

    await waitFor(() => {
      expect(saveExamConstructionConfig).toHaveBeenCalledWith('5', {
        number_of_versions: 1,
        questions_per_exam: 10,
        shuffle_questions: true,
        shuffle_answers: true,
        shuffle_strategy: 'both',
        randomization_seed: null,
        difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
      })
      expect(fetchPoolAvailability).toHaveBeenCalledTimes(1)
    })

    expect(await screen.findByRole('heading', { name: 'Question Availability' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview selection' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Generate exam draft' })).toBeEnabled()
  })

  it('disables generation while edits are invalid and enables it after automatic refresh', async () => {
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

    const generateButton = await screen.findByRole('button', { name: 'Generate exam draft' })
    expect(generateButton).toBeEnabled()

    fireEvent.change(document.getElementById('distribution-easy'), {
      target: { value: '2' },
    })
    expect(generateButton).toBeDisabled()
    expect(saveExamConstructionConfig).not.toHaveBeenCalled()

    fireEvent.change(document.getElementById('distribution-medium'), {
      target: { value: '6' },
    })

    await waitFor(() => {
      expect(saveExamConstructionConfig).toHaveBeenCalledWith('5', {
        number_of_versions: 1,
        questions_per_exam: 10,
        shuffle_questions: true,
        shuffle_answers: true,
        shuffle_strategy: 'questions',
        randomization_seed: '0123456789abcdef',
        difficulty_distribution: { easy: 2, medium: 6, hard: 2 },
      })
      expect(fetchPoolAvailability).toHaveBeenCalledTimes(2)
      expect(generateButton).toBeEnabled()
    })
  })

  it('keeps Question Availability visible with guidance when the question count is invalid', async () => {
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

    const availabilityHeading = await screen.findByRole('heading', {
      name: 'Question Availability',
    })

    fireEvent.change(screen.getByLabelText('Questions per exam'), {
      target: { value: '11' },
    })

    expect(availabilityHeading).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Question Availability is paused until the difficulty counts add up to Questions per exam.'
    )
    expect(screen.getByText('Difficulty counts must add up to 11 (currently 10).')).toBeInTheDocument()
    expect(saveExamConstructionConfig).not.toHaveBeenCalled()
  })

  it('automatically validates starting defaults when the first bank is linked', async () => {
    fetchExamConstructionConfig.mockResolvedValueOnce({ data: null })
    fetchExamQuestionPools
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({
        data: [{ pool_id: 2, bank_id: 4, bank_name: 'Bank B' }],
      })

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

    fireEvent.change(await screen.findByLabelText('Add question bank'), {
      target: { value: '4' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Link bank' }))

    await waitFor(() => {
      expect(linkExamQuestionPool).toHaveBeenCalledWith('5', { bank_id: 4 })
      expect(saveExamConstructionConfig).toHaveBeenCalledWith(
        '5',
        expect.objectContaining({
          questions_per_exam: 10,
          difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
        })
      )
      expect(fetchPoolAvailability).toHaveBeenCalledTimes(1)
    })
    expect(await screen.findByRole('heading', { name: 'Question Availability' })).toBeInTheDocument()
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
    expect(screen.queryByText('Configure question counts.')).not.toBeInTheDocument()
    expect(screen.queryByText('Set marks by difficulty.')).not.toBeInTheDocument()
    expect(screen.queryByText(/Calculated from question counts and marks/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Required questions are attached before generation/i)).not.toBeInTheDocument()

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

    const availabilityHeading = await screen.findByText('Question Availability')
    const countsHeading = screen.getByText('Question Counts')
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
    expect(countsHeading.compareDocumentPosition(marksHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(poolsSection.compareDocumentPosition(availabilitySection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(marksHeading.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(marksSection).toBe(difficultySection)
    expect(actions.compareDocumentPosition(mandatorySection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(availabilitySection).not.toHaveTextContent('Banks available to link')
    expect(availabilitySection).not.toHaveTextContent('Live validation against linked banks')
    expect(screen.getByRole('option', { name: 'Bank B — 0 easy · 0 medium · 0 hard' })).toBeInTheDocument()
  })

  it('shows question counts for each bank in the link-bank dropdown', async () => {
    const difficulties = [
      ...Array(4).fill('easy'),
      ...Array(5).fill('medium'),
      'hard',
    ]

    render(
      <ExamAutoGenerationPanel
        examId="5"
        courseId={1}
        offeringId={7}
        availableQuestions={difficulties.map((difficulty, index) => ({
          question_id: index + 1,
          bank_id: 4,
          bank_name: 'Bank B',
          question_text: `Question ${index + 1}`,
          difficulty,
          option_count: 4,
        }))}
        attachedQuestions={[]}
        targetTotalMarks={20}
        onGenerated={vi.fn()}
        onError={vi.fn()}
      />
    )

    expect(await screen.findByRole('option', {
      name: 'Bank B — 4 easy · 5 medium · 1 hard',
    })).toBeInTheDocument()
    expect(screen.getByText('Total marks:')).toHaveTextContent('19 / 20')
    expect(screen.getByRole('button', { name: 'Generate exam draft' })).toBeDisabled()

    fireEvent.change(document.getElementById('marks-hard'), {
      target: { value: '3.5' },
    })

    expect(screen.getByText('Total marks:')).toHaveTextContent('20 / 20')
    expect(screen.getByRole('button', { name: 'Generate exam draft' })).toBeEnabled()
  })

  it('highlights shortages and readiness and consolidates no-spare warnings', async () => {
    fetchPoolAvailability.mockResolvedValueOnce({
      data: {
        ...baseAvailability,
        is_valid: false,
        available_by_difficulty: { easy: 0, medium: 5, hard: 1 },
        required_by_difficulty: { easy: 4, medium: 5, hard: 1 },
        warnings: [
          'Using all 4 available easy questions from linked pools.',
          'Using all 5 available medium questions from linked pools.',
        ],
        errors: ['Insufficient questions for difficulty distribution: need 4 more easy'],
      },
    })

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

    const availabilitySection = (await screen.findByRole('heading', {
      name: 'Question Availability',
    })).closest('section')
    const shortageStatus = within(availabilitySection).getByText('4 more needed')
    const readyStatuses = within(availabilitySection).getAllByText('Ready')

    expect(shortageStatus.closest('div').className).toMatch(/availabilityShortage/)
    expect(readyStatuses).toHaveLength(2)
    readyStatuses.forEach((status) => {
      expect(status.closest('div').className).toMatch(/availabilityReady/)
    })
    expect(within(availabilitySection).getByText(
      'No spare easy and medium questions — variants will reuse the same ones.'
    )).toBeInTheDocument()
    expect(within(availabilitySection).queryByText(
      'Using all 4 available easy questions from linked pools.'
    )).not.toBeInTheDocument()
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
    expect(screen.getByRole('button', { name: 'Preview selection' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Generate exam draft' })).toBeDisabled()
    expect(previewExamSelection).not.toHaveBeenCalled()
    expect(autoGenerateExamQuestions).not.toHaveBeenCalled()
  })

  it('surfaces a visible error when availability becomes stale before generation', async () => {
    const shortage = 'Insufficient questions for difficulty distribution: need 6 more easy, need 1 more hard'
    const onError = vi.fn()
    const shortageAvailability = {
      ...baseAvailability,
      is_valid: false,
      errors: [shortage],
    }
    fetchPoolAvailability
      .mockResolvedValueOnce({ data: baseAvailability })
      .mockResolvedValueOnce({ data: baseAvailability })
      .mockResolvedValueOnce({ data: shortageAvailability })
    autoGenerateExamQuestions.mockRejectedValueOnce(new Error(shortage))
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

    fireEvent.click(await screen.findByRole('button', { name: 'Generate exam draft' }))

    expect(await screen.findByText(/Not enough questions: need 6 more easy and 1 more hard/i)).toHaveTextContent(
      'Reduce these counts in Generation Configuration or link banks with more easy and hard questions.'
    )
    await waitFor(() => {
      expect(fetchPoolAvailability).toHaveBeenCalledTimes(3)
    })
    expect(onError).toHaveBeenCalledWith(
      'Fix the shortage shown in Question Availability before continuing.'
    )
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
        offeringId={7}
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
    const availabilitySection = screen.getByRole('heading', { name: 'Question Availability' }).closest('section')
    expect(availabilitySection).toHaveTextContent('hard13✓ Ready')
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

  it('keeps configuration editable and disables generation when availability cannot load', async () => {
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
    render(
      <ExamAutoGenerationPanel
        examId={5}
        courseId={1}
        offeringId={7}
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={onError}
      />
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Generation Configuration',
      })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Generate exam draft' })
    ).toBeDisabled()
    expect(onError).toHaveBeenCalledWith('Unable to load auto-generation settings.')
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
