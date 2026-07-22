import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  applyExamPreset: vi.fn(),
  createExamPreset: vi.fn(),
  deleteExamPreset: vi.fn(),
  fetchExamConstructionConfig: vi.fn(),
  fetchExamParameterHistory: vi.fn(),
  fetchExamPresets: vi.fn(),
  generateExamRandomizationSeed: vi.fn(),
  getBackendErrorMessage: vi.fn((_error, fallback) => fallback),
  patchExamConstructionConfig: vi.fn(),
}))

import {
  createExamPreset,
  deleteExamPreset,
  fetchExamConstructionConfig,
  fetchExamParameterHistory,
  fetchExamPresets,
  patchExamConstructionConfig,
} from '../api/client'
import ExamParametersPanel from '../components/exams/ExamParametersPanel'

function renderPanel (props = {}) {
  return render(<ExamParametersPanel examId="5" examStatus="draft" {...props} />)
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
})

async function openEditing () {
  renderPanel()
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))
}

async function loadPreset (name) {
  fireEvent.click(screen.getByRole('button', { name: 'Load Preset' }))
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(`^${name}`) }))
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

  it('recomputes displayed percentages when Questions per exam changes', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Enter Percentage' }))
    expect(screen.getByLabelText('easy')).toHaveValue('30')

    fireEvent.change(screen.getByLabelText('Questions per exam'), { target: { value: '20' } })

    expect(screen.getByLabelText('easy')).toHaveValue('15')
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

describe('ExamParametersPanel Versions / Questions per exam', () => {
  it('leaves Versions blank instead of showing 0 when cleared', async () => {
    await openEditing()
    const versionsInput = screen.getByLabelText('Versions')

    fireEvent.change(versionsInput, { target: { value: '' } })

    expect(versionsInput).toHaveValue(null)
  })

  it('leaves Questions per exam blank instead of showing 0 when cleared', async () => {
    await openEditing()
    const questionsInput = screen.getByLabelText('Questions per exam')

    fireEvent.change(questionsInput, { target: { value: '' } })

    expect(questionsInput).toHaveValue(null)
  })

  it('disables Confirm and Save while Versions or Questions per exam is blank', async () => {
    await openEditing()
    const versionsInput = screen.getByLabelText('Versions')

    fireEvent.change(versionsInput, { target: { value: '' } })

    expect(screen.getByText('Versions and Questions per exam are required.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm and Save' })).toBeDisabled()
  })
})

describe('ExamParametersPanel presets', () => {
  it('lists built-in presets by plain name with no question count', async () => {
    await openEditing()
    fireEvent.click(screen.getByRole('button', { name: 'Load Preset' }))

    const options = await screen.findAllByRole('option')
    const labels = options.map((option) => option.textContent)

    expect(labels.some((label) => label.startsWith('Quiz'))).toBe(true)
    expect(labels.some((label) => label.startsWith('Midterm'))).toBe(true)
    expect(labels.some((label) => label.startsWith('Final'))).toBe(true)
    expect(labels.some((label) => /\d/.test(label))).toBe(false)
  })

  it('loads a built-in preset with every field blank', async () => {
    await openEditing()

    await loadPreset('Quiz')

    expect(screen.getByLabelText('Versions')).toHaveValue(null)
    expect(screen.getByLabelText('Questions per exam')).toHaveValue(null)
    expect(screen.getByLabelText('easy')).toHaveValue(null)
    expect(screen.getByLabelText('medium')).toHaveValue(null)
    expect(screen.getByLabelText('hard')).toHaveValue(null)
  })

  it('Clear All resets every field to blank', async () => {
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Clear All' }))

    expect(screen.getByLabelText('Versions')).toHaveValue(null)
    expect(screen.getByLabelText('Questions per exam')).toHaveValue(null)
    expect(screen.getByLabelText('easy')).toHaveValue(null)
  })

  it('reverts fields to the saved config when Cancel is clicked after loading a preset', async () => {
    await openEditing()

    await loadPreset('Quiz')
    expect(screen.getByLabelText('Versions')).toHaveValue(null)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Parameters' }))

    expect(screen.getByLabelText('Versions')).toHaveValue(BASE_CONFIG.number_of_versions)
  })

  it('deletes a saved preset directly from the Load Preset dropdown', async () => {
    fetchExamPresets.mockResolvedValue({
      data: [{ preset_id: 7, name: 'My Preset', configuration: BASE_CONFIG }],
    })
    await openEditing()
    fireEvent.click(screen.getByRole('button', { name: 'Load Preset' }))
    await screen.findByRole('option', { name: /My Preset/ })

    fireEvent.click(screen.getByRole('button', { name: 'Delete My Preset' }))

    expect(deleteExamPreset).toHaveBeenCalledWith(7)
  })

  it('does not offer a delete affordance for built-in presets', async () => {
    await openEditing()
    fireEvent.click(screen.getByRole('button', { name: 'Load Preset' }))
    await screen.findByRole('option', { name: /Quiz/ })

    expect(screen.queryByRole('button', { name: 'Delete Quiz' })).not.toBeInTheDocument()
  })
})

describe('ExamParametersPanel View Presets popup', () => {
  it('shows View Presets next to Export History CSV once history is open', async () => {
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'View History' }))

    expect(screen.getByRole('button', { name: 'Export History CSV' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View Presets' })).toBeInTheDocument()
  })

  it('lists every built-in and saved preset with a summary when opened', async () => {
    fetchExamPresets.mockResolvedValue({
      data: [{ preset_id: 7, name: 'My Preset', configuration: BASE_CONFIG }],
    })
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'View History' }))
    fireEvent.click(screen.getByRole('button', { name: 'View Presets' }))

    await screen.findByRole('heading', { name: 'All Presets' })
    const popover = within(screen.getByRole('dialog'))
    expect(popover.getByText('Quiz')).toBeInTheDocument()
    expect(popover.getByText('Midterm')).toBeInTheDocument()
    expect(popover.getByText('Final')).toBeInTheDocument()
    expect(popover.getByText('My Preset')).toBeInTheDocument()
    expect(popover.getByText('1 version · 10 questions · easy 3 · medium 5 · hard 2')).toBeInTheDocument()
  })

  it('closes the presets popup', async () => {
    renderPanel()
    fireEvent.click(await screen.findByRole('button', { name: 'View History' }))
    fireEvent.click(screen.getByRole('button', { name: 'View Presets' }))
    await screen.findByRole('heading', { name: 'All Presets' })

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('heading', { name: 'All Presets' })).not.toBeInTheDocument()
  })
})

describe('ExamParametersPanel action feedback', () => {
  it('clears an action error banner on its own after about a second', async () => {
    patchExamConstructionConfig.mockRejectedValueOnce(new Error('boom'))
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm and Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save exam parameters.')
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument(), { timeout: 2000 })
  })
})

describe('ExamParametersPanel preset saving', () => {
  it('shows a success message even if the follow-up preset list refresh fails', async () => {
    createExamPreset.mockResolvedValue({ data: { preset_id: 1, name: 'My Preset', configuration: BASE_CONFIG } })
    fetchExamPresets.mockResolvedValueOnce({ data: [] }).mockRejectedValueOnce(new Error('network blip'))
    await openEditing()

    fireEvent.click(screen.getByRole('button', { name: 'Save as Preset' }))

    await waitFor(() => expect(createExamPreset).toHaveBeenCalled())
    expect(await screen.findByText('Preset saved.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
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
    expect(screen.queryByLabelText('easy')).not.toBeInTheDocument()
  })
})
