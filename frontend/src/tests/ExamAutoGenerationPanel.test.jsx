import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  autoGenerateExamQuestions: vi.fn(),
  bulkAttachExamQuestions: vi.fn(),
  createExamPreset: vi.fn(),
  deleteExamQuestion: vi.fn(),
  fetchExamConstructionConfig: vi.fn(),
  fetchExamPresets: vi.fn(),
  fetchExamQuestionPools: vi.fn(),
  fetchPoolAvailability: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
  linkExamQuestionPool: vi.fn(),
  previewExamSelection: vi.fn(),
  saveExamConstructionConfig: vi.fn(),
  unlinkExamQuestionPool: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
}))

import {
  autoGenerateExamQuestions,
  bulkAttachExamQuestions,
  createExamPreset,
  fetchExamConstructionConfig,
  fetchExamPresets,
  fetchExamQuestionPools,
  fetchPoolAvailability,
  getBackendErrorMessage,
  linkExamQuestionPool,
  previewExamSelection,
  saveExamConstructionConfig,
  unlinkExamQuestionPool,
} from '../api/client'
import { fetchQuestionBanks } from '../api/question_bank'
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
  capacity_by_difficulty: { easy: 8, medium: 8, hard: 4 },
  is_valid: true,
  warnings: [],
  errors: [],
}

const REPLACEMENT_PROMPT = 'Generating replaces non-mandatory questions. Continue?'

function renderPanel (props = {}) {
  return render(
    <ExamAutoGenerationPanel
      examId="5"
      courseId="2"
      selectedBankId="3"
      availableQuestions={[]}
      attachedQuestions={[]}
      onGenerated={vi.fn()}
      onError={vi.fn()}
      onPeekNextQuestionNumberBase={() => 0}
      onCommitQuestionNumbers={vi.fn()}
      {...props}
    />
  )
}

async function openGenerationPreview () {
  const previewButton = await screen.findByRole('button', { name: 'Preview & Generate' })
  expect(screen.queryByRole('button', { name: 'Generate exam' })).not.toBeInTheDocument()
  fireEvent.click(previewButton)
  return screen.findByRole('button', { name: 'Generate exam' })
}

async function previewAndGenerate () {
  const generateButton = await openGenerationPreview()
  fireEvent.click(generateButton)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', vi.fn(() => true))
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
  fetchQuestionBanks.mockResolvedValue({
    data: [
      { bank_id: 3, bank_name: 'Bank A' },
      { bank_id: 4, bank_name: 'Bank B' },
    ],
  })
  fetchPoolAvailability.mockResolvedValue({ data: baseAvailability })
  fetchExamPresets.mockResolvedValue({ data: [] })
  createExamPreset.mockResolvedValue({ data: {} })
  linkExamQuestionPool.mockResolvedValue({ data: {} })
  unlinkExamQuestionPool.mockResolvedValue({ data: {} })
  saveExamConstructionConfig.mockResolvedValue({ data: {} })
  autoGenerateExamQuestions.mockResolvedValue({
    data: { total_marks: 18 },
  })
  bulkAttachExamQuestions.mockResolvedValue({ data: [] })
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
      'Question counts must add up to 10 (currently 8).'
    )
  })
})

describe('ExamAutoGenerationPanel', () => {
  it('prompts for a question bank when none is selected yet', async () => {
    renderPanel({ selectedBankId: '' })

    expect(
      await screen.findByText(/Choose a question bank above/i)
    ).toBeInTheDocument()
    expect(linkExamQuestionPool).not.toHaveBeenCalled()
  })

  it('links the externally-selected bank as the generation pool on load', async () => {
    fetchExamQuestionPools
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({
        data: [{ pool_id: 1, bank_id: 3, bank_name: 'Bank A' }],
      })

    renderPanel()

    await waitFor(() => {
      expect(linkExamQuestionPool).toHaveBeenCalledWith('5', { bank_id: 3 })
    })
    expect(await screen.findByText(/Generating from/i)).toHaveTextContent('Bank A')
  })

  it('refreshes and shows question availability immediately after linking a bank', async () => {
    fetchExamConstructionConfig.mockResolvedValueOnce({
      data: {
        number_of_versions: 1,
        questions_per_exam: 0,
        shuffle_questions: true,
        shuffle_answers: true,
        shuffle_strategy: 'both',
        randomization_seed: null,
        difficulty_distribution: {},
      },
    })
    fetchExamQuestionPools
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({
        data: [{ pool_id: 1, bank_id: 3, bank_name: 'Bank A' }],
      })
    fetchPoolAvailability
      .mockResolvedValueOnce({
        data: {
          ...baseAvailability,
          available_by_difficulty: { easy: 0, medium: 0, hard: 0 },
          capacity_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        },
      })
      .mockResolvedValueOnce({
        data: {
          ...baseAvailability,
          capacity_by_difficulty: { easy: 4, medium: 5, hard: 6 },
        },
      })

    renderPanel()

    await waitFor(() => {
      expect(linkExamQuestionPool).toHaveBeenCalledWith('5', { bank_id: 3 })
      expect(fetchPoolAvailability).toHaveBeenCalledTimes(2)
    })

    const availability = await screen.findByRole('region', {
      name: 'Question Availability',
    })
    expect(within(availability).getByText('4')).toBeInTheDocument()
    expect(within(availability).getByText('5')).toBeInTheDocument()
    expect(within(availability).getByText('6')).toBeInTheDocument()
  })

  it('links the newly selected bank without unlinking already-pooled banks when the dropdown changes', async () => {
    const { rerender } = renderPanel()

    await screen.findByText(/Generating from/i)

    fetchExamQuestionPools.mockResolvedValueOnce({
      data: [
        { pool_id: 1, bank_id: 3, bank_name: 'Bank A' },
        { pool_id: 2, bank_id: 4, bank_name: 'Bank B' },
      ],
    })

    rerender(
      <ExamAutoGenerationPanel
        examId="5"
        courseId="2"
        selectedBankId="4"
        availableQuestions={[]}
        attachedQuestions={[]}
        onGenerated={vi.fn()}
        onError={vi.fn()}
        onPeekNextQuestionNumberBase={() => 0}
        onCommitQuestionNumbers={vi.fn()}
      />
    )

    await waitFor(() => {
      expect(linkExamQuestionPool).toHaveBeenCalledWith('5', { bank_id: 4 })
    })
    expect(unlinkExamQuestionPool).not.toHaveBeenCalled()
  })

  it('does not render a redundant linked-question-banks card', async () => {
    fetchExamQuestionPools.mockResolvedValue({
      data: [
        { pool_id: 1, bank_id: 3, bank_name: 'Bank A' },
        { pool_id: 2, bank_id: 4, bank_name: 'Bank B' },
      ],
    })

    renderPanel()

    await screen.findByText(/Generating from/i)
    expect(screen.queryByRole('heading', { name: 'Linked Question Banks' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Unlink' })).not.toBeInTheDocument()
  })

  it('warns when linked banks share the same questions in the pool', async () => {
    fetchExamQuestionPools.mockResolvedValue({
      data: [
        { pool_id: 1, bank_id: 3, bank_name: 'Bank A' },
        { pool_id: 2, bank_id: 4, bank_name: 'Bank B' },
      ],
    })

    renderPanel({
      availableQuestions: [
        { question_id: 10, bank_id: 3, question_text: 'Shared Q', difficulty: 'easy' },
        { question_id: 10, bank_id: 4, question_text: 'Shared Q', difficulty: 'easy' },
        { question_id: 11, bank_id: 3, question_text: 'Only A', difficulty: 'medium' },
      ],
    })

    expect(await screen.findByText(/share 1 of the same question/i)).toBeInTheDocument()
    expect(screen.getByText(/Generating from/i)).toHaveTextContent('Bank A, Bank B')
  })

  it('uses pool capacity as starting defaults when no construction config is saved yet, and persists them on Preview', async () => {
    // No config saved yet (questions_per_exam 0 / empty distribution is the
    // GET endpoint's own "nothing saved" sentinel) — defaults must come
    // from what the linked pools can actually supply, not a hardcoded guess.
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
    fetchPoolAvailability.mockResolvedValueOnce({
      data: { ...baseAvailability, capacity_by_difficulty: { easy: 4, medium: 6, hard: 2 } },
    })

    renderPanel()

    expect(await screen.findByText(/Question Availability below reflects the currently linked banks/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Questions per exam')).toHaveValue(12)
    expect(document.getElementById('distribution-easy')).toHaveValue(4)
    expect(document.getElementById('distribution-medium')).toHaveValue(6)
    expect(document.getElementById('distribution-hard')).toHaveValue(2)

    // Nothing is saved automatically in the background anymore — only an
    // explicit Preview click persists the configuration.
    expect(saveExamConstructionConfig).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Preview & Generate' }))

    await waitFor(() => {
      expect(saveExamConstructionConfig).toHaveBeenCalledWith('5', {
        number_of_versions: 1,
        questions_per_exam: 12,
        shuffle_questions: true,
        shuffle_answers: true,
        shuffle_strategy: 'both',
        randomization_seed: null,
        difficulty_distribution: { easy: 4, medium: 6, hard: 2 },
      })
    })
  })

  it('allocates a newly-mandatory question number from the shared counter, not a max over the (possibly stale) attachedQuestions prop', async () => {
    // Regression test: a prior removal on the manual-selection side can
    // locally compact attachedQuestions' question_numbers without yet
    // persisting that to the backend (Save Draft hasn't run). Computing a
    // start number from that array's max, as this used to do, could collide
    // with a number the backend still has assigned to another row and 409.
    // The fix reads the start number from the same monotonic counter the
    // manual add flow uses (onPeekNextQuestionNumberBase), independent of
    // attachedQuestions' local display state.
    const onCommitQuestionNumbers = vi.fn()
    renderPanel({
      availableQuestions: [
        { question_id: 50, bank_id: 3, question_text: 'Pool question', difficulty: 'easy', bank_name: 'Bank A' },
      ],
      attachedQuestions: [{ question_id: 10, question_number: 1, is_mandatory: false, status: 'active' }],
      onPeekNextQuestionNumberBase: () => 5,
      onCommitQuestionNumbers,
    })

    await screen.findByText(/Generating from/i)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mandatory: Pool question' }))
    await previewAndGenerate()

    await waitFor(() => {
      expect(bulkAttachExamQuestions).toHaveBeenCalledWith('5', {
        questions: [{ question_id: 50, question_number: 6, is_mandatory: true }],
      })
    })
    expect(onCommitQuestionNumbers).toHaveBeenCalledWith(6)
  })

  it('does not send marks_by_difficulty when the marks inputs are left at their defaults', async () => {
    renderPanel()

    await screen.findByText(/Generating from/i)
    await previewAndGenerate()

    await waitFor(() => {
      expect(autoGenerateExamQuestions).toHaveBeenCalledWith(
        '5',
        expect.objectContaining({ marks_by_difficulty: null })
      )
    })
  })

  it('sends only the marks level the instructor actually edited', async () => {
    renderPanel()

    await screen.findByText(/Generating from/i)
    fireEvent.change(document.getElementById('marks-easy'), { target: { value: '7' } })
    await previewAndGenerate()

    await waitFor(() => {
      expect(autoGenerateExamQuestions).toHaveBeenCalledWith(
        '5',
        expect.objectContaining({ marks_by_difficulty: { easy: 7 } })
      )
    })
  })

  it('includes points-eligible marks fallback for a mandatory question in an untouched difficulty', async () => {
    renderPanel({
      availableQuestions: [
        { question_id: 50, bank_id: 3, question_text: 'Pool question', difficulty: 'easy', bank_name: 'Bank A' },
      ],
      attachedQuestions: [],
      onPeekNextQuestionNumberBase: () => 0,
    })

    await screen.findByText(/Generating from/i)
    // Touch only "medium" -- "easy" (this mandatory question's difficulty)
    // stays untouched, so its marks must still be omitted.
    fireEvent.change(document.getElementById('marks-medium'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mandatory: Pool question' }))
    await previewAndGenerate()

    await waitFor(() => {
      expect(bulkAttachExamQuestions).toHaveBeenCalledWith('5', {
        questions: [{ question_id: 50, question_number: 1, is_mandatory: true }],
      })
    })
  })

  it('cancels preview-confirmed generation when replacement of non-mandatory questions is declined', async () => {
    window.confirm.mockReturnValueOnce(false)
    renderPanel({
      attachedQuestions: [
        { question_id: 10, exam_question_id: 90, is_mandatory: false, is_excluded: false },
      ],
    })

    const generateButton = await openGenerationPreview()
    expect(screen.queryByText(/Generating replaces non-mandatory/i)).not.toBeInTheDocument()

    fireEvent.click(generateButton)

    expect(window.confirm).toHaveBeenCalledWith(REPLACEMENT_PROMPT)
    expect(autoGenerateExamQuestions).not.toHaveBeenCalled()
  })

  it('continues preview-confirmed generation when replacement of non-mandatory questions is confirmed', async () => {
    const onGenerated = vi.fn()
    renderPanel({
      attachedQuestions: [
        { question_id: 10, exam_question_id: 90, is_mandatory: false, is_excluded: false },
      ],
      onGenerated,
    })

    await previewAndGenerate()

    expect(window.confirm).toHaveBeenCalledWith(REPLACEMENT_PROMPT)
    await waitFor(() => {
      expect(autoGenerateExamQuestions).toHaveBeenCalledWith('5', {
        randomization_seed: null,
        clear_existing_non_mandatory: true,
        marks_by_difficulty: null,
      })
      expect(onGenerated).toHaveBeenCalledWith({ total_marks: 18 })
    })
  })

  it('does not surface a blocking error just from loading a known-invalid availability', async () => {
    const onError = vi.fn()
    fetchPoolAvailability.mockResolvedValue({
      data: { ...baseAvailability, is_valid: false, errors: ['Insufficient questions for difficulty distribution: need 1 more hard'] },
    })

    renderPanel({ onError })

    await screen.findByRole('heading', { name: 'Question Availability' })
    expect(onError).not.toHaveBeenCalledWith(
      'Fix the shortage shown in Question Availability before continuing.'
    )
    // A known-invalid availability (as opposed to one that just hasn't been
    // re-checked yet after an edit) does disable the buttons directly.
    expect(screen.getByRole('button', { name: 'Preview & Generate' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Generate exam' })).not.toBeInTheDocument()
  })

  it('does not block Preview/Generate just because an edit has not been re-checked yet', async () => {
    renderPanel()

    const previewButton = await screen.findByRole('button', { name: 'Preview & Generate' })
    expect(previewButton).toBeEnabled()

    // Editing only "easy" temporarily makes the distribution not add up to
    // questions_per_exam — that (not the now-removed debounce) is what
    // disables the button here.
    fireEvent.change(document.getElementById('distribution-easy'), {
      target: { value: '2' },
    })
    expect(previewButton).toBeDisabled()

    // Once the counts add back up, the button re-enables immediately —
    // there's no more background re-check to wait for.
    fireEvent.change(document.getElementById('distribution-medium'), {
      target: { value: '6' },
    })
    expect(previewButton).toBeEnabled()
    expect(saveExamConstructionConfig).not.toHaveBeenCalled()

    fireEvent.click(previewButton)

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
    })
  })

  it('keeps Question Availability visible with guidance when the question count is invalid', async () => {
    renderPanel()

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
    expect(screen.getByText('Question counts must add up to 11 (currently 10).')).toBeInTheDocument()
  })

  it('renders auto-generation sections and validates distribution inline', async () => {
    renderPanel({
      availableQuestions: [
        {
          question_id: 11,
          bank_id: 3,
          bank_name: 'Bank A',
          question_text: 'Sample question',
          difficulty: 'easy',
          option_count: 4,
        },
      ],
    })

    expect(await screen.findByRole('region', { name: 'Difficulty Distribution' })).toBeInTheDocument()
    expect(screen.getByText('Select Mandatory Questions')).toBeInTheDocument()

    fireEvent.change(document.getElementById('distribution-easy'), {
      target: { value: '1' },
    })

    await waitFor(() => {
      expect(
        screen.getByText('Question counts must add up to 10 (currently 8).')
      ).toBeInTheDocument()
    })
  })

  it('populates Questions per exam and difficulty counts from a selected template', async () => {
    fetchExamPresets.mockResolvedValue({
      data: [
        {
          preset_id: 9,
          name: 'Quiz Template',
          configuration: {
            questions_per_exam: 6,
            difficulty_distribution: { easy: 4, medium: 2, hard: 0 },
          },
        },
      ],
    })
    renderPanel()

    const select = await screen.findByLabelText('Exam template')
    fireEvent.change(select, { target: { value: '9' } })

    expect(await screen.findByLabelText('Questions per exam')).toHaveValue(6)
    expect(document.getElementById('distribution-easy')).toHaveValue(4)
    expect(document.getElementById('distribution-medium')).toHaveValue(2)
    expect(document.getElementById('distribution-hard')).toHaveValue(0)
  })

  it('saves the current configuration as a new template', async () => {
    vi.stubGlobal('prompt', vi.fn(() => 'My Template'))
    renderPanel()
    await screen.findByLabelText('Questions per exam')

    fireEvent.click(screen.getByRole('button', { name: 'Save Current as Template' }))

    await waitFor(() => {
      expect(createExamPreset).toHaveBeenCalledWith(expect.objectContaining({
        name: 'My Template',
        configuration: expect.objectContaining({ questions_per_exam: 10 }),
      }))
    })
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

    renderPanel()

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

    renderPanel()

    expect(await screen.findByText(/Not enough questions/i)).toHaveTextContent(
      'Not enough questions: need 1 more hard. Reduce this count in Generation Configuration or link banks with more hard questions.'
    )
    expect(screen.getByRole('button', { name: 'Preview & Generate' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Generate exam' })).not.toBeInTheDocument()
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
      .mockResolvedValueOnce({ data: shortageAvailability })
    autoGenerateExamQuestions.mockRejectedValueOnce(new Error(shortage))
    getBackendErrorMessage.mockReturnValueOnce(shortage)

    renderPanel({ onError })

    fireEvent.click(await screen.findByRole('button', { name: 'Preview & Generate' }))

    expect(await screen.findByText(/Not enough questions: need 6 more easy and 1 more hard/i)).toHaveTextContent(
      'Reduce these counts in Generation Configuration or link banks with more easy and hard questions.'
    )
    expect(screen.queryByRole('button', { name: 'Generate exam' })).not.toBeInTheDocument()
    expect(onError).toHaveBeenCalledWith(
      'Fix the shortage shown in Question Availability before continuing.'
    )
  })

  it('requires preview before exposing the generation action', async () => {
    renderPanel()

    expect(await screen.findByRole('button', { name: 'Preview & Generate' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Generate exam' })).not.toBeInTheDocument()

    await openGenerationPreview()
    expect(autoGenerateExamQuestions).not.toHaveBeenCalled()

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
    renderPanel()

    await previewAndGenerate()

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

  it('confirms generation and lets the user continue through the normal finalize action', async () => {
    const onContinueToFinalize = vi.fn()
    renderPanel({ onContinueToFinalize })

    await previewAndGenerate()

    expect(await screen.findByRole('heading', { name: 'Exam Generated' })).toBeInTheDocument()
    expect(screen.getByText(/exam questions were generated successfully/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Continue to Finalize Exam' }))
    expect(onContinueToFinalize).toHaveBeenCalledTimes(1)
  })

  it('disables continue to finalization when requirements are not met', async () => {
    renderPanel({ canFinalize: false })

    await previewAndGenerate()

    const continueButton = await screen.findByRole('button', { name: 'Continue to Finalize Exam' })
    expect(continueButton).toBeDisabled()
    expect(continueButton).toHaveAttribute(
      'title',
      'Complete the finalization requirements before continuing.'
    )
  })

  it('keeps configuration editable and disables generation when availability cannot load', async () => {
    fetchExamQuestionPools.mockResolvedValue({ data: [] })
    fetchPoolAvailability.mockRejectedValue({
      response: {
        data: {
          detail:
            'Please select the difficulty distribution for the exam you want to auto-generate',
        },
      },
    })

    const onError = vi.fn()
    renderPanel({ onError })

    expect(
      await screen.findByRole('heading', {
        name: 'Generation Configuration',
      })
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: 'Preview & Generate' })
    ).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Generate exam' })).not.toBeInTheDocument()
    expect(onError).toHaveBeenCalledWith('Unable to load auto-generation settings.')
  })
})
