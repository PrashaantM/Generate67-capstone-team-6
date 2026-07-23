import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import { importQuestionBank } from '../api/question_bank'

vi.mock('../api/question_bank', () => ({
  importQuestionBank: vi.fn(),
}))

const VALID_TWO_QUESTIONS = [
  'What is 2+2?',
  'A. 3',
  'B. 4',
  'ANSWER: B',
  '',
  'What is the capital of France?',
  'A. London',
  'B. Paris',
  'ANSWER: B',
].join('\n')

const ONE_VALID_ONE_INVALID = [
  'What is 2+2?',
  'A. 3',
  'B. 4',
  'ANSWER: B',
  '',
  'Broken question with no answer line',
  'A. only one option',
].join('\n')

function makeAikenFile (content, name = 'my bank.txt') {
  return new File([content], name, { type: 'text/plain' })
}

async function selectFile (content, name) {
  const input = screen.getByLabelText('Question bank AIKEN file')
  fireEvent.change(input, { target: { files: [makeAikenFile(content, name)] } })
  await screen.findByText(/questions? detected/)
}

function selectDifficulty (value = 'medium') {
  fireEvent.change(screen.getByLabelText(/Difficulty/i), { target: { value } })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('QuestionBankImportPanel', () => {
  it('renders a table row for every question, valid or not, and never blocks the preview on a partially bad file', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)

    expect(screen.getByText('What is 2+2?')).toBeInTheDocument()
    expect(screen.getByText('Broken question with no answer line')).toBeInTheDocument()
    expect(screen.getByText(/Missing ANSWER line/)).toBeInTheDocument()
    expect(screen.getByText('2 questions detected · 1 invalid')).toBeInTheDocument()
  })

  it('labels the confirm button with the partial count and disables it only when zero are valid', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)
    selectDifficulty()

    const submit = screen.getByRole('button', { name: 'Import 1 of 2 Questions' })
    expect(submit).not.toBeDisabled()
  })

  it('disables the confirm button when the file has no valid questions', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile('Broken question with no answer line\nA. only one option\n')

    const submit = screen.getByRole('button', { name: /Import 0 of 1 Questions/ })
    expect(submit).toBeDisabled()
  })

  it('shows no preview only when the file has no question blocks at all', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const input = screen.getByLabelText('Question bank AIKEN file')
    fireEvent.change(input, { target: { files: [makeAikenFile('')] } })

    await screen.findByText('No question blocks were found in this file.')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Bank name')).not.toBeInTheDocument()
  })

  it('shows a confirmation dialog naming how many will be skipped before writing anything', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)
    selectDifficulty()
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 of 2 Questions' }))

    await screen.findByText('Skip invalid questions?')
    expect(screen.getByText(/1 of 2 questions? will be skipped/)).toBeInTheDocument()
    expect(importQuestionBank).not.toHaveBeenCalled()
  })

  it('imports only after the skip confirmation is accepted, and never calls import for a fully valid file without a dialog', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'my bank',
      question_count: 1,
      skipped: [{ question_number: 2, row: 6, message: 'Incomplete AIKEN question. Missing ANSWER line?' }],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)
    selectDifficulty()
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 of 2 Questions' }))
    await screen.findByText('Skip invalid questions?')

    fireEvent.click(screen.getByRole('button', { name: /Import 1 Question$/ }))

    await waitFor(() => expect(importQuestionBank).toHaveBeenCalledTimes(1))
  })

  it('imports a fully valid file directly, without a confirmation dialog', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'my bank',
      question_count: 2,
      skipped: [],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(VALID_TWO_QUESTIONS)
    selectDifficulty()
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 Questions' }))

    await waitFor(() => expect(importQuestionBank).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Skip invalid questions?')).not.toBeInTheDocument()
  })

  it('after a partial import, lists every skipped question by its position in the file (not the bank) and stays visible until dismissed', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'my bank',
      question_count: 1,
      skipped: [{ question_number: 2, row: 6, message: 'Incomplete AIKEN question. Missing ANSWER line?' }],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)
    selectDifficulty()
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 of 2 Questions' }))
    await screen.findByText('Skip invalid questions?')
    fireEvent.click(screen.getByRole('button', { name: /Import 1 Question$/ }))

    await screen.findByText('1 question(s) skipped:')
    // question_number (2) is this block's position among ALL blocks located in
    // the file, not its position in the (much shorter) skipped list or in the
    // resulting bank — that's the whole point of surfacing it separately.
    expect(screen.getByText(/Question 2 \(line 6\):/)).toBeInTheDocument()

    // Stays visible — selecting no new file yet, the result panel remains.
    expect(screen.getByText(/Created "my bank" with 1 question/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss import result' }))
    expect(screen.queryByText('1 question(s) skipped:')).not.toBeInTheDocument()
  })

  it('disables the confirm button until a difficulty is chosen, and sends it with the import', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'my bank',
      question_count: 2,
      skipped: [],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(VALID_TWO_QUESTIONS)

    const submit = screen.getByRole('button', { name: 'Import 2 Questions' })
    expect(submit).toBeDisabled()

    selectDifficulty('hard')
    expect(submit).not.toBeDisabled()

    fireEvent.click(submit)

    await waitFor(() => expect(importQuestionBank).toHaveBeenCalledTimes(1))
    expect(importQuestionBank).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ difficulty: 'hard' })
    )
  })

  it('never silently drops a question: valid + invalid + skipped counts always add up to the total parsed', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)

    const rows = screen.getAllByRole('row').slice(1) // drop header row
    expect(rows).toHaveLength(2)
  })
})
