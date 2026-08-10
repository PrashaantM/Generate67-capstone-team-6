import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  autoGenerateExamQuestions: vi.fn(),
  bulkAttachExamQuestions: vi.fn(),
  createExamPreset: vi.fn(),
  deleteExamQuestion: vi.fn(),
  applyReconciliation: vi.fn(),
  fetchExamConstructionConfig: vi.fn(),
  fetchExamParameterHistory: vi.fn(),
  fetchExamPresets: vi.fn(),
  updateExamQuestion: vi.fn(),
  fetchExamQuestionPools: vi.fn(),
  fetchPoolAvailability: vi.fn(),
  fetchReconciliationPreview: vi.fn(),
  generateExamRandomizationSeed: vi.fn(),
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
  applyReconciliation,
  autoGenerateExamQuestions,
  bulkAttachExamQuestions,
  createExamPreset,
  fetchExamConstructionConfig,
  fetchExamParameterHistory,
  fetchExamPresets,
  fetchReconciliationPreview,
  fetchExamQuestionPools,
  fetchPoolAvailability,
  getBackendErrorMessage,
  linkExamQuestionPool,
  previewExamSelection,
  saveExamConstructionConfig,
  unlinkExamQuestionPool,
  updateExamQuestion,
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
  fetchExamParameterHistory.mockResolvedValue({ data: [] })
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
    // Nothing is configured yet, so difficulty targeting is off and capacity
    // is reported as one number (4 + 5 + 6) rather than three bands.
    expect(within(availability).getByText('any difficulty')).toBeInTheDocument()
    expect(within(availability).getByText('15')).toBeInTheDocument()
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

  it('starts a new exam on a plain question count, with difficulty targeting off, and persists that on Preview', async () => {
    // No config saved yet (questions_per_exam 0 / empty distribution is the
    // GET endpoint's own "nothing saved" sentinel) — the count defaults to
    // what the linked pools can supply, and difficulty stays untargeted:
    // choosing a per-difficulty split is an Advanced opt-in, not the default.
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
    // The difficulty inputs are not even rendered until Advanced is enabled.
    expect(document.getElementById('distribution-easy')).toBeNull()
    expect(screen.getByText('Any 12 questions from the pool, regardless of difficulty.')).toBeInTheDocument()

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
        difficulty_distribution: { easy: 0, medium: 0, hard: 0 },
      })
    })
  })

  it('draws on a difficulty split only once Advanced is switched on', async () => {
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

    await screen.findByText('Any 12 questions from the pool, regardless of difficulty.')

    fireEvent.click(screen.getByRole('checkbox', {
      name: 'Advanced: choose how many easy, medium, and hard questions',
    }))

    // Seeded from the count already chosen, so the split starts valid rather
    // than at an unsaveable zero total.
    expect(screen.getByText('Questions are drawn to match the counts below.')).toBeInTheDocument()
    const total = ['easy', 'medium', 'hard'].reduce(
      (sum, level) => sum + Number(document.getElementById(`distribution-${level}`).value), 0
    )
    expect(total).toBe(12)
  })

  it('sets Mandatory and Exclude on an attached question, and never both at once', async () => {
    const attached = [{
      exam_question_id: 91,
      question_id: 11,
      question_text: 'Attached question',
      difficulty: 'easy',
      bank_name: 'Bank A',
      is_mandatory: false,
      is_excluded: false,
      is_user_excluded: false,
    }]
    updateExamQuestion.mockResolvedValue({ data: {} })

    renderPanel({ attachedQuestions: attached })

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Mandatory: Attached question' }))
    await waitFor(() => {
      expect(updateExamQuestion).toHaveBeenCalledWith('5', 91, { is_mandatory: true })
    })

    // Excluding clears mandatory in the same write: a question cannot be both
    // required and never drawn.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Exclude: Attached question' }))
    await waitFor(() => {
      expect(updateExamQuestion).toHaveBeenCalledWith('5', 91, {
        is_excluded: true,
        is_user_excluded: true,
        is_mandatory: false,
      })
    })
  })

  it('un-excluding clears the instructor exclusion so the question is drawable again', async () => {
    const attached = [{
      exam_question_id: 92,
      question_id: 12,
      question_text: 'Excluded question',
      difficulty: 'hard',
      bank_name: 'Bank A',
      is_mandatory: false,
      is_excluded: true,
      is_user_excluded: true,
    }]
    updateExamQuestion.mockResolvedValue({ data: {} })

    renderPanel({ attachedQuestions: attached })

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Exclude: Excluded question' }))
    await waitFor(() => {
      expect(updateExamQuestion).toHaveBeenCalledWith('5', 92, {
        is_excluded: false,
        is_user_excluded: false,
      })
    })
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

  it('never disables Preview/Generate because of a difficulty count', async () => {
    // Questions per exam is derived from the split now, so a count can never
    // fail to "add up" and can never gate the action.
    renderPanel()

    const previewButton = await screen.findByRole('button', { name: 'Preview & Generate' })
    expect(previewButton).toBeEnabled()

    fireEvent.change(document.getElementById('distribution-easy'), {
      target: { value: '2' },
    })
    expect(previewButton).toBeEnabled()
    expect(saveExamConstructionConfig).not.toHaveBeenCalled()
  })

  it('rescales the difficulty split when Questions per exam changes', async () => {
    // Raising the count no longer strands the instructor with a split that no
    // longer adds up -- it is rebalanced the same way the Exam Parameters
    // panel does it, so the configuration stays saveable.
    renderPanel()

    await screen.findByRole('heading', { name: 'Question Availability' })

    fireEvent.change(screen.getByLabelText('Questions per exam'), {
      target: { value: '11' },
    })

    expect(
      screen.queryByText('Question counts must add up to 11 (currently 10).')
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText('easy question count')).toHaveValue(3)
    expect(screen.getByLabelText('medium question count')).toHaveValue(6)
    expect(screen.getByLabelText('hard question count')).toHaveValue(2)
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
    expect(screen.getByText('Attached Questions')).toBeInTheDocument()

    fireEvent.change(document.getElementById('distribution-easy'), {
      target: { value: '1' },
    })

    // No error: Questions per exam follows the split instead of constraining it.
    await waitFor(() => {
      expect(screen.getByLabelText('Questions per exam')).toHaveValue(8)
    })
    expect(screen.queryByText(/must add up to/)).not.toBeInTheDocument()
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

  it('applies a template that carries shuffle and no difficulty split, replacing what is on screen', async () => {
    // A template stores rules, not questions: applying one must put the panel
    // into exactly the mode the template was saved in, including "no
    // difficulty targeting", which is expressed by the absence of counts.
    fetchExamPresets.mockResolvedValue({
      data: [{
        preset_id: 9,
        name: 'Weekly Quiz',
        configuration: {
          number_of_versions: 1,
          questions_per_exam: 10,
          shuffle_strategy: 'both',
          difficulty_distribution: {},
        },
      }],
    })

    renderPanel()

    // Starts targeted, from the saved config in the default mocks.
    await screen.findByLabelText('easy question count')

    fireEvent.change(await screen.findByLabelText('Exam template'), {
      target: { value: '9' },
    })

    expect(screen.getByLabelText('Questions per exam')).toHaveValue(10)
    expect(screen.getByLabelText('Shuffle')).toHaveValue('both')
    expect(document.getElementById('distribution-easy')).toBeNull()
    expect(
      screen.getByText('Any 10 questions from the pool, regardless of difficulty.')
    ).toBeInTheDocument()
  })

  it('applies a configuration change to questions already attached instead of regenerating', async () => {
    // The reconciliation flow that used to live in the standalone Exam
    // Parameters card: resize the exam that is already built, keeping the
    // questions that are on it.
    const attached = [
      { exam_question_id: 1, question_id: 11, difficulty: 'easy', is_excluded: false, is_mandatory: false },
      { exam_question_id: 2, question_id: 12, difficulty: 'medium', is_excluded: false, is_mandatory: false },
    ]
    fetchReconciliationPreview.mockResolvedValue({
      data: {
        added_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        removed_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        reincludable_excluded: [],
        shortfall: { easy: 0, medium: 0, hard: 0 },
        has_shortfall: false,
        mandatory_conflict: { easy: 0, medium: 0, hard: 0 },
        has_mandatory_conflict: false,
        available_by_difficulty: { easy: 5, medium: 5, hard: 5 },
      },
    })
    applyReconciliation.mockResolvedValue({ data: { exam_id: 5, config: {} } })

    renderPanel({ attachedQuestions: attached })

    // Saved config asks for 10; only 2 are attached, so the two differ.
    const applyButton = await screen.findByRole('button', { name: 'Apply to attached questions' })
    fireEvent.click(applyButton)

    await waitFor(() => {
      expect(fetchReconciliationPreview).toHaveBeenCalledWith('5', {
        questions_per_exam: 10,
        difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
      })
      expect(applyReconciliation).toHaveBeenCalledWith('5', expect.objectContaining({
        questions_per_exam: 10,
        reinclude_question_ids: [],
      }))
    })
    // Never regenerates as a side effect of resizing.
    expect(autoGenerateExamQuestions).not.toHaveBeenCalled()
  })

  it('offers previously excluded questions before drawing fresh ones when growing the exam', async () => {
    const attached = [
      { exam_question_id: 1, question_id: 11, difficulty: 'easy', is_excluded: false, is_mandatory: false },
    ]
    fetchReconciliationPreview.mockResolvedValue({
      data: {
        added_by_difficulty: { easy: 2, medium: 0, hard: 0 },
        removed_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        reincludable_excluded: [
          { question_id: 21, question_text: 'Previously excluded question', difficulty: 'easy' },
        ],
        shortfall: { easy: 0, medium: 0, hard: 0 },
        has_shortfall: false,
        mandatory_conflict: { easy: 0, medium: 0, hard: 0 },
        has_mandatory_conflict: false,
        available_by_difficulty: { easy: 5, medium: 5, hard: 5 },
      },
    })
    applyReconciliation.mockResolvedValue({ data: { exam_id: 5, config: {} } })

    renderPanel({ attachedQuestions: attached })

    fireEvent.click(await screen.findByRole('button', { name: 'Apply to attached questions' }))

    expect(await screen.findByText('Previously excluded question')).toBeInTheDocument()
    expect(applyReconciliation).not.toHaveBeenCalled()
  })

  it('blocks a resize that would have to drop a mandatory question', async () => {
    const attached = [
      { exam_question_id: 1, question_id: 11, difficulty: 'easy', is_excluded: false, is_mandatory: true },
    ]
    fetchReconciliationPreview.mockResolvedValue({
      data: {
        added_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        removed_by_difficulty: { easy: 1, medium: 0, hard: 0 },
        reincludable_excluded: [],
        shortfall: { easy: 0, medium: 0, hard: 0 },
        has_shortfall: false,
        mandatory_conflict: { easy: 1, medium: 0, hard: 0 },
        has_mandatory_conflict: true,
        available_by_difficulty: { easy: 0, medium: 0, hard: 0 },
      },
    })
    const onError = vi.fn()

    renderPanel({ attachedQuestions: attached, onError })

    fireEvent.click(await screen.findByRole('button', { name: 'Apply to attached questions' }))

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        expect.stringContaining('mandatory')
      )
    })
    expect(applyReconciliation).not.toHaveBeenCalled()
  })

  it('will not save a template until the configuration has actually changed', async () => {
    renderPanel({ showTemplates: true })

    const saveButton = await screen.findByRole('button', { name: 'Save Current as Template' })
    // Straight off the saved config, there is nothing new to store.
    expect(saveButton).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '7' } })
    expect(saveButton).toBeEnabled()
  })

  it('previews the rules a template will carry and only saves once confirmed', async () => {
    createExamPreset.mockResolvedValue({ data: { preset_id: 3, name: 'Weekly Quiz' } })
    renderPanel({ showTemplates: true })

    await screen.findByRole('button', { name: 'Save Current as Template' })
    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Current as Template' }))

    // The preview states what is stored, and what is deliberately not.
    expect(await screen.findByText(/never stores the questions themselves/i)).toBeInTheDocument()
    expect(createExamPreset).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Template name'), { target: { value: 'Weekly Quiz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }))

    await waitFor(() => {
      expect(createExamPreset).toHaveBeenCalledWith({
        name: 'Weekly Quiz',
        configuration: expect.objectContaining({ questions_per_exam: 7 }),
      })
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
