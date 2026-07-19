import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
    expect(easyPercent).toHaveValue(30)

    fireEvent.change(easyPercent, { target: { value: '50' } })
    fireEvent.blur(easyPercent)

    fireEvent.click(screen.getByRole('button', { name: 'Enter Count' }))
    expect(screen.getByLabelText('easy')).toHaveValue(5)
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
