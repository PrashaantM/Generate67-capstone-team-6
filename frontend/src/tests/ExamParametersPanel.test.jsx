import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  applyReconciliation: vi.fn(),
  createExamPreset: vi.fn(),
  deleteExamPreset: vi.fn(),
  fetchExamConstructionConfig: vi.fn(),
  fetchExamParameterHistory: vi.fn(),
  fetchExamPresets: vi.fn(),
  fetchPoolAvailability: vi.fn(),
  fetchReconciliationPreview: vi.fn(),
  generateExamRandomizationSeed: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
  patchExamConstructionConfig: vi.fn(),
}))

import {
  applyReconciliation,
  createExamPreset,
  deleteExamPreset,
  fetchExamConstructionConfig,
  fetchExamParameterHistory,
  fetchExamPresets,
  fetchPoolAvailability,
  fetchReconciliationPreview,
  generateExamRandomizationSeed,
  patchExamConstructionConfig,
} from '../api/client'
import ExamParametersPanel from '../components/exams/ExamParametersPanel'

function renderPanel (props = {}) {
  return render(<ExamParametersPanel examId="5" examStatus="draft" defaultExpanded {...props} />)
}

const BASE_CONFIG = {
  number_of_versions: 1,
  questions_per_exam: 10,
  shuffle_strategy: 'both',
  randomization_seed: null,
  difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', vi.fn(() => true))
  vi.stubGlobal('prompt', vi.fn(() => 'My Preset'))
  fetchExamConstructionConfig.mockResolvedValue({ data: BASE_CONFIG })
  fetchExamParameterHistory.mockResolvedValue({ data: [] })
  fetchExamPresets.mockResolvedValue({ data: [] })
  patchExamConstructionConfig.mockResolvedValue({ data: BASE_CONFIG })
  // Generous capacity by default so cap validation never blocks the
  // existing 10 / 3-5-2 fixtures used throughout this file.
  fetchPoolAvailability.mockResolvedValue({
    data: { capacity_by_difficulty: { easy: 50, medium: 50, hard: 50 } },
  })
  fetchReconciliationPreview.mockResolvedValue({
    data: {
      added_by_difficulty: { easy: 0, medium: 0, hard: 0 },
      removed_by_difficulty: { easy: 0, medium: 0, hard: 0 },
      reincludable_excluded: [],
      shortfall: { easy: 0, medium: 0, hard: 0 },
      has_shortfall: false,
    },
  })
  applyReconciliation.mockResolvedValue({
    data: { config: BASE_CONFIG, questions: [], removed_mandatory_question_ids: [] },
  })
  // Save Changes / Apply Changes now generate a fresh seed as part of the
  // commit itself (it's no longer a separate user-facing action).
  generateExamRandomizationSeed.mockResolvedValue({ data: { randomization_seed: 'generated-seed-value' } })
})

describe('ExamParametersPanel collapse control', () => {
  it('starts collapsed by default and toggles the parameter controls', async () => {
    render(<ExamParametersPanel examId="5" examStatus="draft" />)

    const toggle = await screen.findByRole('button', { name: 'Exam Parameters' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Edit Parameters' })).not.toBeInTheDocument()

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByRole('button', { name: 'Edit Parameters' })).toBeInTheDocument()

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Edit Parameters' })).not.toBeInTheDocument()
  })
})

async function openEditing () {
  renderPanel()
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
}

async function loadPreset (name) {
  fireEvent.click(screen.getByRole('button', { name: 'Load Parameters' }))
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(`^${name}`) }))
  // The toolbar trigger is labeled "Load Parameters"; the confirm button
  // inside the preview is labeled "Load Preset" — scope to the open dialog
  // to target the confirm button specifically.
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Load Preset' }))
}

const BLANK_PRESET = {
  preset_id: 7,
  name: 'My Preset',
  configuration: {
    number_of_versions: '',
    questions_per_exam: '',
    shuffle_strategy: 'both',
    randomization_seed: null,
    difficulty_distribution: { easy: '', medium: '', hard: '' },
  },
}

describe('ExamParametersPanel difficulty distribution', () => {
  it('leaves a cleared difficulty field blank instead of showing 0', async () => {
    await openEditing()
    const easyInput = screen.getByLabelText('easy')

    fireEvent.change(easyInput, { target: { value: '' } })

    expect(easyInput).toHaveValue(null)
  })

  it('auto-fills the third difficulty field once two are entered and focus leaves the group', async () => {
    await openEditing()
    const easyInput = screen.getByLabelText('easy')
    const mediumInput = screen.getByLabelText('medium')
    const hardInput = screen.getByLabelText('hard')

    fireEvent.change(hardInput, { target: { value: '' } })
    fireEvent.change(easyInput, { target: { value: '4' } })
    fireEvent.change(mediumInput, { target: { value: '4' } })
    fireEvent.blur(mediumInput)

    await waitFor(() => expect(hardInput).toHaveValue(2))
    expect(screen.getByText('Auto-filled')).toBeInTheDocument()
  })

  it('clears the "Auto-filled" note once the user edits the auto-filled field', async () => {
    await openEditing()
    const easyInput = screen.getByLabelText('easy')
    const mediumInput = screen.getByLabelText('medium')
    const hardInput = screen.getByLabelText('hard')

    fireEvent.change(hardInput, { target: { value: '' } })
    fireEvent.change(easyInput, { target: { value: '4' } })
    fireEvent.change(mediumInput, { target: { value: '4' } })
    fireEvent.blur(mediumInput)
    await waitFor(() => expect(screen.getByText('Auto-filled')).toBeInTheDocument())

    fireEvent.change(hardInput, { target: { value: '3' } })

    expect(screen.queryByText('Auto-filled')).not.toBeInTheDocument()
  })

  it('switches to percentage inputs and converts back to counts on blur', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Percentage' }))

    const easyPercent = screen.getByLabelText('easy')
    expect(easyPercent).toHaveValue('30')

    fireEvent.change(easyPercent, { target: { value: '50' } })
    fireEvent.blur(easyPercent)

    fireEvent.click(screen.getByRole('button', { name: 'Enter Count' }))
    expect(screen.getByLabelText('easy')).toHaveValue(5)
  })

  it('rebalances counts (and keeps percentages stable) when Questions per exam is increased', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Percentage' }))
    expect(screen.getByLabelText('easy')).toHaveValue('30')

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '20' } })

    // Counts scale proportionally (3/5/2 out of 10 -> 6/10/4 out of 20), so
    // the percentage split is unchanged rather than going stale.
    expect(screen.getByLabelText('easy')).toHaveValue('30')

    fireEvent.click(screen.getByRole('button', { name: 'Enter Count' }))
    expect(screen.getByLabelText('easy')).toHaveValue(6)
    expect(screen.getByLabelText('medium')).toHaveValue(10)
    expect(screen.getByLabelText('hard')).toHaveValue(4)
  })

  it('converts percentages that sum to exactly 100% into counts that sum to the full total, despite independent rounding', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Percentage' }))

    // 33/33/34% of 10 rounds per-field to 3/3/3 = 9, which would previously
    // leave the distribution permanently 1 short of Questions per exam.
    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '33' } })
    fireEvent.blur(screen.getByLabelText('easy'))
    fireEvent.change(screen.getByLabelText('medium'), { target: { value: '33' } })
    fireEvent.blur(screen.getByLabelText('medium'))
    fireEvent.change(screen.getByLabelText('hard'), { target: { value: '34' } })
    fireEvent.blur(screen.getByLabelText('hard'))

    fireEvent.click(screen.getByRole('button', { name: 'Enter Count' }))
    const easy = Number(screen.getByLabelText('easy').value)
    const medium = Number(screen.getByLabelText('medium').value)
    const hard = Number(screen.getByLabelText('hard').value)
    expect(easy + medium + hard).toBe(10)
    expect(screen.queryByText(/Difficulty distribution totals/)).not.toBeInTheDocument()
  })

  it('renders percentage inputs as plain text fields without numeric spinners', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Percentage' }))

    expect(screen.getByLabelText('easy')).toHaveAttribute('type', 'text')
  })

  it('auto-fills the third percentage field to 100% once two are entered and focus leaves the group', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Percentage' }))
    fireEvent.change(screen.getByLabelText('hard'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '20' } })
    fireEvent.change(screen.getByLabelText('medium'), { target: { value: '50' } })
    fireEvent.blur(screen.getByLabelText('medium'))

    await waitFor(() => expect(screen.getByLabelText('hard')).toHaveValue('30'))
    expect(screen.getByText('Auto-filled')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Count' }))
    expect(screen.getByLabelText('easy')).toHaveValue(2)
    expect(screen.getByLabelText('medium')).toHaveValue(5)
    // "hard" still carries the "Auto-filled" note, which is nested inside the
    // same implicit <label>, so getByLabelText('hard') would also match that
    // note's text — scope the lookup to the "hard" field's own label instead.
    const hardLabel = screen.getByText('hard').closest('label')
    expect(within(hardLabel).getByRole('spinbutton')).toHaveValue(3)
  })

  it('shows a live question-count preview next to each percentage field', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Percentage' }))
    expect(screen.getByText('(3 questions)')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '40' } })
    expect(screen.getByText('(4 questions)')).toBeInTheDocument()
  })

  it('clamps a percentage typed above 100 to 100, in both the field and its preview', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Percentage' }))

    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '150' } })

    expect(screen.getByLabelText('easy')).toHaveValue('100')
    expect(screen.getByText('(10 questions)')).toBeInTheDocument()

    fireEvent.blur(screen.getByLabelText('easy'))
    fireEvent.click(screen.getByRole('button', { name: 'Enter Count' }))
    expect(screen.getByLabelText('easy')).toHaveValue(10)
  })
})

describe('ExamParametersPanel Questions per exam', () => {
  it('leaves Questions per exam blank instead of showing 0 when cleared', async () => {
    await openEditing()
    const questionsInput = screen.getByLabelText('Questions per exam')

    fireEvent.change(questionsInput, { target: { value: '' } })

    expect(questionsInput).toHaveValue(null)
  })

  it('disables Save Changes and Apply Changes while Questions per exam is blank', async () => {
    await openEditing()
    const questionsInput = screen.getByLabelText('Questions per exam')

    fireEvent.change(questionsInput, { target: { value: '' } })

    expect(screen.getByText('Questions per exam is required.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Apply Changes' })).toBeDisabled()
  })
})

describe('ExamParametersPanel presets', () => {
  it('lists saved presets by name with a values summary', async () => {
    fetchExamPresets.mockResolvedValue({ data: [BLANK_PRESET] })
    await openEditing()
    fireEvent.click(screen.getByRole('button', { name: 'Load Parameters' }))

    const options = await screen.findAllByRole('option')
    const labels = options.map((option) => option.textContent)

    expect(labels.some((label) => label.startsWith('My Preset'))).toBe(true)
  })

  it("previews a preset's values before loading it into the draft", async () => {
    fetchExamPresets.mockResolvedValue({ data: [BLANK_PRESET] })
    await openEditing()
    fireEvent.click(screen.getByRole('button', { name: 'Load Parameters' }))
    fireEvent.click(await screen.findByRole('option', { name: /My Preset/ }))

    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Load Preset' })).toBeInTheDocument()
    // Selecting a preset for preview must not touch the draft form yet.
    expect(screen.getByLabelText('Questions per exam')).toHaveValue(BASE_CONFIG.questions_per_exam)
  })

  it('loads a preset into the draft once "Load this preset" is confirmed', async () => {
    fetchExamPresets.mockResolvedValue({ data: [BLANK_PRESET] })
    await openEditing()

    await loadPreset('My Preset')

    expect(screen.getByLabelText('Questions per exam')).toHaveValue(null)
    expect(screen.getByLabelText('easy')).toHaveValue(null)
    expect(screen.getByLabelText('medium')).toHaveValue(null)
    expect(screen.getByLabelText('hard')).toHaveValue(null)
  })

  it('reverts fields to the saved config when the panel is collapsed after loading a preset', async () => {
    fetchExamPresets.mockResolvedValue({ data: [BLANK_PRESET] })
    await openEditing()

    await loadPreset('My Preset')
    expect(screen.getByLabelText('Questions per exam')).toHaveValue(null)

    fireEvent.click(screen.getByRole('button', { name: 'Exam Parameters' }))
    fireEvent.click(screen.getByRole('button', { name: 'Exam Parameters' }))

    expect(screen.getByLabelText('Questions per exam')).toHaveValue(BASE_CONFIG.questions_per_exam)
  })

  it('deletes a saved preset directly from the Load Parameters dropdown', async () => {
    fetchExamPresets.mockResolvedValue({
      data: [{ preset_id: 7, name: 'My Preset', configuration: BASE_CONFIG }],
    })
    await openEditing()
    fireEvent.click(screen.getByRole('button', { name: 'Load Parameters' }))
    await screen.findByRole('option', { name: /My Preset/ })

    fireEvent.click(screen.getByRole('button', { name: 'Delete My Preset' }))

    expect(deleteExamPreset).toHaveBeenCalledWith(7)
  })
})

describe('ExamParametersPanel History', () => {
  it('opens the parameter history as an inline scrollable panel with an Export History as CSV button', async () => {
    fetchExamParameterHistory.mockResolvedValue({
      data: [{ change_id: 1, changed_at: '2026-01-01T00:00:00Z', parameter_name: 'questions_per_exam', old_value: '5', new_value: '10' }],
    })
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'View History' }))

    expect(await screen.findByRole('heading', { name: 'Parameter History' })).toBeInTheDocument()
    expect(screen.getByText(/questions_per_exam/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export History as CSV' })).toBeInTheDocument()
    // It's an inline panel, not a modal popup.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('disables Export History as CSV when there is no history yet', async () => {
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'View History' }))

    await screen.findByRole('heading', { name: 'Parameter History' })
    expect(screen.getByRole('button', { name: 'Export History as CSV' })).toBeDisabled()
  })

  it('toggles the history panel closed via the View History / Hide History button', async () => {
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'View History' }))
    await screen.findByRole('heading', { name: 'Parameter History' })

    fireEvent.click(screen.getByRole('button', { name: 'Hide History' }))

    expect(screen.queryByRole('heading', { name: 'Parameter History' })).not.toBeInTheDocument()
  })

  it('closes the history panel via its own Close button', async () => {
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'View History' }))
    await screen.findByRole('heading', { name: 'Parameter History' })

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('heading', { name: 'Parameter History' })).not.toBeInTheDocument()
  })
})

describe('ExamParametersPanel action feedback', () => {
  it('clears an action error banner on its own after about a second', async () => {
    patchExamConstructionConfig.mockRejectedValueOnce(new Error('boom'))
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save exam parameters.')
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument(), { timeout: 2000 })
  })
})

describe('ExamParametersPanel Save Changes', () => {
  it('saves exam parameters and creates a preset from the same values in one click', async () => {
    createExamPreset.mockResolvedValue({ data: { preset_id: 1, name: 'My Preset', configuration: BASE_CONFIG } })
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(patchExamConstructionConfig).toHaveBeenCalled())
    await waitFor(() => expect(createExamPreset).toHaveBeenCalledWith({
      name: 'My Preset',
      configuration: { ...BASE_CONFIG, randomization_seed: 'generated-seed-value' },
    }))
    expect(await screen.findByText('Parameters saved and preset created.')).toBeInTheDocument()
  })

  it('still reports the exam save as successful if creating the preset fails', async () => {
    createExamPreset.mockRejectedValue(new Error('boom'))
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(patchExamConstructionConfig).toHaveBeenCalled())
    expect(await screen.findByText('Parameters saved, but the preset could not be created.')).toBeInTheDocument()
  })

  it('skips preset creation when the preset name prompt is left blank', async () => {
    vi.stubGlobal('prompt', vi.fn(() => ''))
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(patchExamConstructionConfig).toHaveBeenCalled())
    expect(createExamPreset).not.toHaveBeenCalled()
  })
})

function makeAttachedQuestion (id, difficulty, opts = {}) {
  return {
    exam_question_id: id,
    question_id: id,
    question_number: id,
    marks: 1,
    is_mandatory: false,
    is_excluded: false,
    difficulty,
    ...opts,
  }
}

describe('ExamParametersPanel bank-aware capacity', () => {
  it('derives starting defaults from capacity_by_difficulty instead of a hardcoded 10 when nothing is saved yet', async () => {
    fetchExamConstructionConfig.mockResolvedValue({
      data: {
        exam_id: 5,
        number_of_versions: 1,
        questions_per_exam: 0,
        shuffle_strategy: 'both',
        randomization_seed: null,
        difficulty_distribution: {},
      },
    })
    fetchPoolAvailability.mockResolvedValue({
      data: { capacity_by_difficulty: { easy: 4, medium: 6, hard: 2 } },
    })

    renderPanel()

    expect(await screen.findByText('easy 4 · medium 6 · hard 2')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
  })

  it('defaults to all-zero (not 10 / 3-5-2) when no pools are linked yet', async () => {
    fetchExamConstructionConfig.mockResolvedValue({
      data: {
        exam_id: 5,
        number_of_versions: 1,
        questions_per_exam: 0,
        shuffle_strategy: 'both',
        randomization_seed: null,
        difficulty_distribution: {},
      },
    })
    fetchPoolAvailability.mockResolvedValue({
      data: { capacity_by_difficulty: { easy: 0, medium: 0, hard: 0 } },
    })

    renderPanel()

    expect(await screen.findByText('easy 0 · medium 0 · hard 0')).toBeInTheDocument()
    expect(screen.getByText('0')).toBeInTheDocument()
  })

  it('blocks Save with the cap message when a difficulty count exceeds capacity', async () => {
    fetchPoolAvailability.mockResolvedValue({
      data: { capacity_by_difficulty: { easy: 2, medium: 50, hard: 50 } },
    })

    await openEditing()

    expect(await screen.findByText('Only 2 easy questions available across linked banks.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()
  })

  it('refetches capacity after questions are attached, instead of using the stale mount-time snapshot', async () => {
    // Mirrors adding questions through Select Your Questions: capacity is
    // 0/0/0 at initial mount (nothing attached, no pools linked yet), then
    // questions get attached (persisted server-side immediately), which
    // also grows what get_pool_capacity reports since it counts attached
    // questions as capacity regardless of pool links.
    fetchPoolAvailability.mockResolvedValue({
      data: { capacity_by_difficulty: { easy: 0, medium: 0, hard: 0 } },
    })

    const { rerender } = renderPanel({ attachedQuestions: [] })
    await screen.findByRole('button', { name: 'Edit Parameters' })

    fetchPoolAvailability.mockResolvedValue({
      data: { capacity_by_difficulty: { easy: 2, medium: 2, hard: 1 } },
    })
    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy'),
      makeAttachedQuestion(2, 'easy'),
      makeAttachedQuestion(3, 'medium'),
      makeAttachedQuestion(4, 'medium'),
      makeAttachedQuestion(5, 'hard'),
    ]
    rerender(
      <ExamParametersPanel examId="5" examStatus="draft" attachedQuestions={attachedQuestions} />
    )

    await waitFor(() => {
      expect(fetchPoolAvailability).toHaveBeenCalledTimes(2)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Edit Parameters' }))

    expect(screen.queryByText(/available across linked banks/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).not.toBeDisabled()
  })
})

describe('ExamParametersPanel stat cards reflect attached questions', () => {
  it('updates the stat cards when attachedQuestions changes, without a new backend call', async () => {
    const { rerender } = renderPanel({ attachedQuestions: [] })
    await screen.findByRole('button', { name: 'Edit Parameters' })
    expect(screen.getByText('easy 3 · medium 5 · hard 2')).toBeInTheDocument()

    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy'),
      makeAttachedQuestion(2, 'easy'),
      makeAttachedQuestion(3, 'medium', { is_excluded: true }),
    ]
    const fetchCallsBefore = fetchExamConstructionConfig.mock.calls.length

    rerender(
      <ExamParametersPanel examId="5" examStatus="draft" attachedQuestions={attachedQuestions} />
    )

    await waitFor(() => {
      expect(screen.getByText('easy 2 · medium 0 · hard 0')).toBeInTheDocument()
    })
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(fetchExamConstructionConfig.mock.calls.length).toBe(fetchCallsBefore)
  })
})

describe('ExamParametersPanel reconciliation on Save', () => {
  it('previews then applies reconciliation when attached questions differ from the new target', async () => {
    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy'),
      makeAttachedQuestion(2, 'easy'),
      makeAttachedQuestion(3, 'medium'),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    // Editing opens matching the exam's actual current composition (2 easy
    // + 1 medium, per attachedQuestions) rather than a stale saved config —
    // bump easy to create a real diff to reconcile.
    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '9' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => {
      expect(fetchReconciliationPreview).toHaveBeenCalledWith('5', {
        questions_per_exam: 10,
        difficulty_distribution: { easy: 9, medium: 1, hard: 0 },
      })
    })
    await waitFor(() => expect(applyReconciliation).toHaveBeenCalled())
    expect(patchExamConstructionConfig).not.toHaveBeenCalled()
  })

  it('skips reconciliation and saves directly when nothing is attached yet', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(patchExamConstructionConfig).toHaveBeenCalled())
    expect(fetchReconciliationPreview).not.toHaveBeenCalled()
    expect(applyReconciliation).not.toHaveBeenCalled()
  })

  it('blocks save and shows the simple bank-capacity error when the preview reports a shortfall', async () => {
    fetchReconciliationPreview.mockResolvedValue({
      data: {
        added_by_difficulty: { easy: 2, medium: 0, hard: 0 },
        removed_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        reincludable_excluded: [],
        shortfall: { easy: 2, medium: 0, hard: 0 },
        has_shortfall: true,
        available_by_difficulty: { easy: 0, medium: 0, hard: 0 },
      },
    })
    const attachedQuestions = [makeAttachedQuestion(1, 'easy')]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    // Editing opens matching the current composition (1 easy); bump it to
    // create the diff the mocked shortfall preview above expects.
    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '3' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(await screen.findByText('Selected question bank does not have enough questions to proceed.')).toBeInTheDocument()
    expect(applyReconciliation).not.toHaveBeenCalled()
  })

  it('opens the reinclude modal when growth can be partly covered by previously excluded questions, then the fresh-questions modal for the remainder', async () => {
    fetchReconciliationPreview.mockResolvedValue({
      data: {
        added_by_difficulty: { easy: 2, medium: 0, hard: 0 },
        removed_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        reincludable_excluded: [
          { exam_question_id: 9, question_id: 9, difficulty: 'easy', marks: 1, is_mandatory: false, question_text: 'Old Excluded Question' },
        ],
        shortfall: { easy: 0, medium: 0, hard: 0 },
        has_shortfall: false,
        available_by_difficulty: { easy: 5, medium: 5, hard: 5 },
      },
    })
    const attachedQuestions = [makeAttachedQuestion(1, 'easy')]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    // Editing opens matching the current composition (1 easy); bump it to
    // create the diff the mocked growth preview above expects.
    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '3' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(await screen.findByRole('heading', { name: 'Re-include previously excluded questions?' })).toBeInTheDocument()
    expect(screen.getByText(/Old Excluded Question/)).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: /Old Excluded Question/ })).toBeChecked()
    expect(applyReconciliation).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    // Reincluding the one candidate covers only 1 of the 2 easy questions
    // needed, so the fresh-questions modal opens for the remaining 1.
    expect(await screen.findByRole('heading', { name: 'Confirm new questions' })).toBeInTheDocument()
    expect(applyReconciliation).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => {
      expect(applyReconciliation).toHaveBeenCalledWith('5', expect.objectContaining({
        reinclude_question_ids: [9],
        difficulty_distribution: { easy: 3, medium: 0, hard: 0 },
      }))
    })
  })

  it('opens the fresh-questions modal directly when there is nothing to reinclude, and lets the split be edited', async () => {
    fetchReconciliationPreview.mockResolvedValue({
      data: {
        added_by_difficulty: { easy: 1, medium: 1, hard: 0 },
        removed_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        reincludable_excluded: [],
        shortfall: { easy: 0, medium: 0, hard: 0 },
        has_shortfall: false,
        available_by_difficulty: { easy: 5, medium: 5, hard: 5 },
      },
    })
    const attachedQuestions = [makeAttachedQuestion(1, 'easy'), makeAttachedQuestion(2, 'medium')]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('medium'), { target: { value: '2' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Confirm new questions' })).toBeInTheDocument()
    expect(applyReconciliation).not.toHaveBeenCalled()

    // Shift the default 1 easy / 1 medium split to 0 easy / 2 medium.
    fireEvent.change(within(dialog).getByLabelText(/easy/), { target: { value: '0' } })
    fireEvent.change(within(dialog).getByLabelText(/medium/), { target: { value: '2' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    await waitFor(() => {
      expect(applyReconciliation).toHaveBeenCalledWith('5', expect.objectContaining({
        reinclude_question_ids: [],
        difficulty_distribution: { easy: 1, medium: 3, hard: 0 },
      }))
    })
  })

  it('blocks confirming the fresh-questions modal when the edited split exceeds bank capacity', async () => {
    fetchReconciliationPreview.mockResolvedValue({
      data: {
        added_by_difficulty: { easy: 1, medium: 1, hard: 0 },
        removed_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        reincludable_excluded: [],
        shortfall: { easy: 0, medium: 0, hard: 0 },
        has_shortfall: false,
        available_by_difficulty: { easy: 5, medium: 1, hard: 5 },
      },
    })
    const attachedQuestions = [makeAttachedQuestion(1, 'easy'), makeAttachedQuestion(2, 'medium')]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('medium'), { target: { value: '2' } })

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/medium/), { target: { value: '2' } })

    expect(within(dialog).getByRole('button', { name: 'Confirm' })).toBeDisabled()
    expect(applyReconciliation).not.toHaveBeenCalled()
  })

  it('blocks Save immediately, without ever calling the preview, when a difficulty count exceeds true bank capacity', async () => {
    // The bank has exactly 3 easy questions and all 3 are attached and
    // included (0 excluded, 0 spare) -- capacity_by_difficulty reflects that
    // ceiling. Asking for a 4th easy question is genuinely infeasible, so
    // this must be rejected live, before Save is even clickable, rather
    // than round-tripping through reconciliation to discover the shortfall.
    fetchPoolAvailability.mockResolvedValue({
      data: { capacity_by_difficulty: { easy: 3, medium: 50, hard: 50 } },
    })
    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy'),
      makeAttachedQuestion(2, 'easy'),
      makeAttachedQuestion(3, 'easy'),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    // Editing opens at 3 easy (matching what's attached); push it past the
    // bank's true capacity of 3.
    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '4' } })

    expect(await screen.findByText('Only 3 easy questions available across linked banks.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(fetchReconciliationPreview).not.toHaveBeenCalled()
    expect(applyReconciliation).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('ExamParametersPanel mandatory-aware editing', () => {
  it("initializes Edit Parameters from the exam's actual current composition, not the stale saved config", async () => {
    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy'),
      makeAttachedQuestion(2, 'easy'),
      makeAttachedQuestion(3, 'medium', { is_mandatory: true }),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    expect(screen.getByLabelText('Questions per exam')).toHaveValue(3)
    expect(screen.getByLabelText('easy')).toHaveValue(2)
    expect(screen.getByLabelText('medium')).toHaveValue(1)
    expect(screen.getByLabelText('hard')).toHaveValue(0)
  })

  it('blocks reducing a difficulty count below its mandatory floor', async () => {
    const attachedQuestions = [
      makeAttachedQuestion(1, 'medium', { is_mandatory: true }),
      makeAttachedQuestion(2, 'medium', { is_mandatory: true }),
      makeAttachedQuestion(3, 'easy'),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    // Draft opens as easy 1 / medium 2 / hard 0 (total 3), 2 of the medium
    // questions are mandatory.

    fireEvent.change(screen.getByLabelText('medium'), { target: { value: '1' } })

    expect(await screen.findByText(/Cannot reduce medium to 1 — 2 mandatory medium question/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()
  })

  it('bumps Questions per exam by the same delta when a single difficulty field is edited', async () => {
    const attachedQuestions = [makeAttachedQuestion(1, 'easy'), makeAttachedQuestion(2, 'medium')]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    // Draft opens as easy 1 / medium 1 / hard 0, total 2.

    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '4' } })

    expect(screen.getByLabelText('Questions per exam')).toHaveValue(5)
    expect(screen.getByLabelText('medium')).toHaveValue(1)
  })

  it('rebalances the difficulty fields proportionally when Questions per exam is decreased', async () => {
    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy'), makeAttachedQuestion(2, 'easy'),
      makeAttachedQuestion(3, 'medium'), makeAttachedQuestion(4, 'medium'),
      makeAttachedQuestion(5, 'hard'), makeAttachedQuestion(6, 'hard'),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    // Draft opens as easy 2 / medium 2 / hard 2, total 6.

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '3' } })

    expect(screen.getByLabelText('easy')).toHaveValue(1)
    expect(screen.getByLabelText('medium')).toHaveValue(1)
    expect(screen.getByLabelText('hard')).toHaveValue(1)
  })

  it('rebalances the difficulty fields proportionally when Questions per exam is increased back up', async () => {
    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy'), makeAttachedQuestion(2, 'easy'),
      makeAttachedQuestion(3, 'medium'), makeAttachedQuestion(4, 'medium'),
      makeAttachedQuestion(5, 'hard'), makeAttachedQuestion(6, 'hard'),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    // Draft opens as easy 2 / medium 2 / hard 2, total 6.

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '3' } })
    expect(screen.getByLabelText('easy')).toHaveValue(1)

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '6' } })

    expect(screen.getByLabelText('easy')).toHaveValue(2)
    expect(screen.getByLabelText('medium')).toHaveValue(2)
    expect(screen.getByLabelText('hard')).toHaveValue(2)
    expect(screen.queryByText(/Difficulty distribution totals/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).not.toBeDisabled()
  })

  it('blocks decreasing Questions per exam below what mandatory questions require', async () => {
    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy', { is_mandatory: true }),
      makeAttachedQuestion(2, 'medium', { is_mandatory: true }),
      makeAttachedQuestion(3, 'hard'),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    // Draft opens as easy 1 / medium 1 / hard 1, total 3; 2 are mandatory.

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '1' } })

    expect(await screen.findByText(/Cannot reduce Questions per exam to 1 — 2 mandatory questions require at least 2 slots\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()
  })

  it('keeps Questions per exam in sync when a difficulty field is backspaced to blank and retyped', async () => {
    // Typing over an existing digit in a real browser goes through an
    // intermediate blank onChange (backspace, then the new digit) — that
    // transient blank must not be mistaken for "nothing to follow" and
    // silently skip adjusting Questions per exam.
    const attachedQuestions = [
      makeAttachedQuestion(1, 'hard', { is_mandatory: true }),
      makeAttachedQuestion(2, 'easy'), makeAttachedQuestion(3, 'easy'),
      makeAttachedQuestion(4, 'hard'), makeAttachedQuestion(5, 'hard'),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    // Draft opens as easy 2 / medium 0 / hard 3, total 5.

    const easyInput = screen.getByLabelText('easy')
    fireEvent.change(easyInput, { target: { value: '' } })
    fireEvent.change(easyInput, { target: { value: '1' } })

    expect(screen.getByLabelText('Questions per exam')).toHaveValue(4)
    expect(screen.getByLabelText('hard')).toHaveValue(3)
    expect(screen.queryByText(/Difficulty distribution totals/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).not.toBeDisabled()
  })

  it('decreasing then increasing Questions per exam back to its original value restores the original counts exactly', async () => {
    // Rebalancing must always scale from the last explicitly-chosen
    // distribution, not chain off the previous rebalance's rounded output —
    // otherwise a round trip can drift into a count the linked banks can't
    // actually supply, even though the original composition was valid.
    fetchPoolAvailability.mockResolvedValue({
      data: { capacity_by_difficulty: { easy: 2, medium: 50, hard: 50 } },
    })
    const attachedQuestions = [
      makeAttachedQuestion(1, 'hard', { is_mandatory: true }),
      makeAttachedQuestion(2, 'easy'), makeAttachedQuestion(3, 'easy'),
      makeAttachedQuestion(4, 'hard'), makeAttachedQuestion(5, 'hard'),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    // Draft opens as easy 2 / medium 0 / hard 3, total 5.

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '5' } })

    expect(screen.getByLabelText('easy')).toHaveValue(2)
    expect(screen.getByLabelText('medium')).toHaveValue(0)
    expect(screen.getByLabelText('hard')).toHaveValue(3)
    expect(screen.queryByText(/available across linked banks/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).not.toBeDisabled()
  })

  it('restores a previously-excluded question to its own difficulty when Questions per exam grows again after a save', async () => {
    // Reproduces decrease -> Save -> increase: unlike the in-session round
    // trip above, reopening Edit Parameters after a save re-seeds the
    // rebalance baseline from the exam's actual (post-exclusion) attached
    // composition, which no longer shows any medium questions at all. The
    // excluded medium question is still attached (is_excluded: true) and
    // should be offered back at medium, not guessed as easy.
    fetchPoolAvailability.mockResolvedValue({
      data: { capacity_by_difficulty: { easy: 2, medium: 50, hard: 50 } },
    })
    const attachedQuestions = [
      makeAttachedQuestion(1, 'easy'),
      makeAttachedQuestion(2, 'easy'),
      makeAttachedQuestion(3, 'medium', { is_excluded: true }),
    ]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    // Draft opens from the actual included composition: easy 2 / medium 0 /
    // hard 0, total 2 (the excluded medium question doesn't count).

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '3' } })

    expect(screen.getByLabelText('medium')).toHaveValue(1)
    expect(screen.getByLabelText('easy')).toHaveValue(2)
    expect(screen.queryByText(/available across linked banks/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save Changes' })).not.toBeDisabled()
  })
})

describe('ExamParametersPanel preset compatibility', () => {
  it('shows a Compatible badge for a preset that fits current capacity and mandatory questions', async () => {
    fetchExamPresets.mockResolvedValue({ data: [{ preset_id: 7, name: 'My Preset', configuration: BASE_CONFIG }] })
    await openEditing()
    fireEvent.click(screen.getByRole('button', { name: 'Load Parameters' }))

    const option = await screen.findByRole('option', { name: /My Preset/ })
    expect(within(option).getByText('Compatible')).toBeInTheDocument()
  })

  it('shows an Incompatible badge for a preset that would exclude a mandatory question', async () => {
    const incompatibleConfig = {
      ...BASE_CONFIG,
      questions_per_exam: 5,
      difficulty_distribution: { easy: 3, medium: 0, hard: 2 },
    }
    fetchExamPresets.mockResolvedValue({ data: [{ preset_id: 7, name: 'Too Few Medium', configuration: incompatibleConfig }] })
    const attachedQuestions = [makeAttachedQuestion(1, 'medium', { is_mandatory: true })]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    fireEvent.click(screen.getByRole('button', { name: 'Load Parameters' }))

    const option = await screen.findByRole('option', { name: /Too Few Medium/ })
    expect(within(option).getByText('Incompatible')).toBeInTheDocument()
  })

  it('applies a compatible preset immediately, without requiring Edit Parameters to be opened first', async () => {
    fetchExamPresets.mockResolvedValue({ data: [{ preset_id: 7, name: 'My Preset', configuration: BASE_CONFIG }] })
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'Load Parameters' }))
    fireEvent.click(await screen.findByRole('option', { name: /My Preset/ }))

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Load Preset' }))

    await waitFor(() => expect(patchExamConstructionConfig).toHaveBeenCalledWith('5', expect.objectContaining({
      questions_per_exam: 10,
      difficulty_distribution: { easy: 3, medium: 5, hard: 2 },
    })))
    expect(createExamPreset).not.toHaveBeenCalled()
  })

  it('routes an incompatible preset through Edit Parameters instead of applying directly', async () => {
    const incompatibleConfig = {
      ...BASE_CONFIG,
      questions_per_exam: 5,
      difficulty_distribution: { easy: 3, medium: 0, hard: 2 },
    }
    fetchExamPresets.mockResolvedValue({ data: [{ preset_id: 7, name: 'Too Few Medium', configuration: incompatibleConfig }] })
    const attachedQuestions = [makeAttachedQuestion(1, 'medium', { is_mandatory: true })]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Load Parameters' }))
    fireEvent.click(await screen.findByRole('option', { name: /Too Few Medium/ }))

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Load Preset' }))

    await waitFor(() => expect(screen.getByLabelText('Questions per exam')).toHaveValue(5))
    expect(patchExamConstructionConfig).not.toHaveBeenCalled()
    expect(applyReconciliation).not.toHaveBeenCalled()
  })
})

describe('ExamParametersPanel Apply Changes', () => {
  it('validates and applies without prompting to save a new preset', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Apply Changes' }))

    await waitFor(() => expect(patchExamConstructionConfig).toHaveBeenCalled())
    expect(createExamPreset).not.toHaveBeenCalled()
  })

  it('opens the reinclude modal (same as Save Changes) when growth needs excluded questions back', async () => {
    fetchReconciliationPreview.mockResolvedValue({
      data: {
        added_by_difficulty: { easy: 1, medium: 0, hard: 0 },
        removed_by_difficulty: { easy: 0, medium: 0, hard: 0 },
        reincludable_excluded: [
          { exam_question_id: 9, question_id: 9, difficulty: 'easy', marks: 1, is_mandatory: false, question_text: 'Old Excluded Question' },
        ],
        shortfall: { easy: 0, medium: 0, hard: 0 },
        has_shortfall: false,
        available_by_difficulty: { easy: 5, medium: 5, hard: 5 },
      },
    })
    const attachedQuestions = [makeAttachedQuestion(1, 'easy')]
    renderPanel({ attachedQuestions })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    fireEvent.change(screen.getByLabelText('easy'), { target: { value: '2' } })

    fireEvent.click(screen.getByRole('button', { name: 'Apply Changes' }))

    expect(await screen.findByRole('heading', { name: 'Re-include previously excluded questions?' })).toBeInTheDocument()
    expect(applyReconciliation).not.toHaveBeenCalled()
  })
})

describe('ExamParametersPanel stale draft handling', () => {
  it('does not restore edit mode from a stale sessionStorage draft once the exam is no longer a draft', async () => {
    const { unmount } = renderPanel({ examStatus: 'draft' })
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
    expect(screen.getByLabelText('easy')).toBeInTheDocument()
    unmount()

    renderPanel({ examStatus: 'finalized' })
    await screen.findByText('Finalized exams cannot edit parameters or generate seeds.')
    // The editable form stays mounted (toggled via the `hidden` attribute
    // rather than an unmount) so switching between view/edit mode never
    // re-renders the whole panel — see ExamParametersPanel's `editing`
    // sections. It must still be genuinely inaccessible, just not absent.
    expect(screen.getByLabelText('easy')).not.toBeVisible()
  })
})
