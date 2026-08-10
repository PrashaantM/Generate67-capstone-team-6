import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import QuestionAppendImportPanel from '../components/questions/QuestionAppendImportPanel'
import { NotificationProvider } from '../context/NotificationContext'
import { importQuestionsCsv } from '../api/client'
import { MAX_IMPORT_FILE_SIZE_BYTES, MAX_IMPORT_QUESTION_BLOCKS } from '../utils/aikenParser'

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client')
  return {
    ...actual,
    importQuestionsCsv: vi.fn(),
  }
})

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

// Respondus CSV: Type, Title/ID, Points, Question Wording, Correct Answer,
// then Choice 1..N. Same format the new-bank panel accepts for .csv.
const VALID_CSV = 'MC,,,What is 2+2?,B,3,4\n'

function makeFile (content, name, type = 'text/plain') {
  return new File([content], name, { type })
}

function renderPanel (props = {}) {
  return render(
    <NotificationProvider>
      <QuestionAppendImportPanel
        bankId="7"
        bankName="Midterm Bank"
        {...props}
      />
    </NotificationProvider>
  )
}

async function selectFile (content, name, type = 'text/plain') {
  const input = screen.getByLabelText('Question import file')
  fireEvent.change(input, { target: { files: [makeFile(content, name, type)] } })
}

beforeEach(() => {
  vi.clearAllMocks()
  importQuestionsCsv.mockResolvedValue({ added: 1, errors: [], skipped: [], warnings: [], file_warnings: [] })
})

describe('QuestionAppendImportPanel', () => {
  it('imports a CSV file with the same editable difficulty and request fields as every other format', async () => {
    renderPanel()

    await selectFile(VALID_CSV, 'questions.csv', 'text/csv')
    await screen.findByText('What is 2+2?')

    // .csv is Respondus CSV here, which carries no in-file difficulty -- so
    // the Difficulty column is the same editable selector the other formats
    // get, not the read-only text the removed in-house CSV format used.
    expect(screen.getByRole('group', { name: /Difficulty for question 1/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    await waitFor(() => expect(importQuestionsCsv).toHaveBeenCalledTimes(1))
    expect(importQuestionsCsv).toHaveBeenCalledWith('7', expect.any(File), {
      difficulties: { 1: 'medium' },
      format: undefined,
      skipPositions: [],
    })
  })

  it('offers to skip an invalid CSV record instead of blocking the whole file', async () => {
    renderPanel()

    await selectFile(
      'MC,,,What is 2+2?,B,3,4\nES,,,Write an essay.,\n',
      'questions.csv',
      'text/csv'
    )
    await screen.findByText(/Unsupported question type/)

    // CSV is lenient now, matching every other format: the valid record is
    // still importable, with the invalid one skipped after confirmation.
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(await screen.findByText('Skip some questions?')).toBeInTheDocument()
  })

  it('rejects an oversized CSV file without parsing it', async () => {
    renderPanel()

    const oversized = makeFile(VALID_CSV, 'huge.csv', 'text/csv')
    Object.defineProperty(oversized, 'size', { value: MAX_IMPORT_FILE_SIZE_BYTES + 1 })

    const input = screen.getByLabelText('Question import file')
    fireEvent.change(input, { target: { files: [oversized] } })

    await screen.findByText(/maximum import file size/)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('rejects a CSV with more rows than the per-import cap, without rendering a preview', async () => {
    renderPanel()

    const row = 'MC,,,What is 2+2?,B,3,4\n'
    const tooManyRows = row.repeat(MAX_IMPORT_QUESTION_BLOCKS + 1)

    await selectFile(tooManyRows, 'huge.csv', 'text/csv')

    await screen.findByText(
      new RegExp(`exceeds the ${MAX_IMPORT_QUESTION_BLOCKS} limit per import`)
    )
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  })

  it('detects AIKEN content from a .txt file, shows an editable difficulty column and no Labels column, and sends difficulties', async () => {
    renderPanel()

    await selectFile(VALID_TWO_QUESTIONS, 'bank.txt')
    await screen.findByText('What is 2+2?')

    expect(screen.getByRole('group', { name: 'Difficulty for question 1' })).toBeInTheDocument()
    expect(screen.queryByText('Labels')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    await waitFor(() => expect(importQuestionsCsv).toHaveBeenCalledTimes(1))
    expect(importQuestionsCsv).toHaveBeenCalledWith(
      '7',
      expect.any(File),
      expect.objectContaining({ difficulties: { 1: 'medium', 2: 'medium' }, format: undefined })
    )
  })

  it('shows a manual format picker for ambiguous content and re-previews with the chosen parser', async () => {
    renderPanel()

    await selectFile('just some prose\nwith no recognizable structure\n', 'bank.txt')

    await screen.findByText("Could not automatically detect this file's format.")

    fireEvent.click(screen.getByRole('radio', { name: 'AIKEN' }))

    // Lenient parsing: unstructured prose still becomes a located (invalid)
    // block rather than "no blocks found" -- mirrors the AIKEN parser's own
    // behavior for the sibling bank-creation flow.
    expect(await screen.findByText('1 question detected · 1 invalid')).toBeInTheDocument()
  })

  it('dispatches a .rtf file to the Respondus text parser', async () => {
    renderPanel()

    const rtf = '{\\rtf1\\ansi 1. What is 2+2?\\par A. 3\\par *B. 4\\par}'
    await selectFile(rtf, 'bank.rtf', 'application/rtf')

    await screen.findByText('What is 2+2?')
    expect(screen.getByText('1 question detected · 0 invalid')).toBeInTheDocument()
  })

  it('rejects a .doc file with the legacy-format message', async () => {
    renderPanel()

    await selectFile('not a real doc file', 'bank.doc', 'application/msword')

    expect(
      await screen.findByText(/Legacy \.doc files are not supported/)
    ).toBeInTheDocument()
  })

  it('imports only the valid blocks of a partially-valid non-CSV file after confirming the skip', async () => {
    importQuestionsCsv.mockResolvedValue({
      added: 1,
      errors: [],
      skipped: [{ question_number: 2, row: 6, message: 'Incomplete AIKEN question. Missing ANSWER line?' }],
      warnings: [],
      file_warnings: [],
    })

    renderPanel()

    await selectFile(ONE_VALID_ONE_INVALID, 'bank.txt')
    await screen.findByText('What is 2+2?')

    fireEvent.click(screen.getByRole('button', { name: 'Import' }))
    await screen.findByText('Skip some questions?')
    fireEvent.click(screen.getByRole('button', { name: /Import 1 Question$/ }))

    await waitFor(() => expect(importQuestionsCsv).toHaveBeenCalledTimes(1))
    // Includes an entry for the invalid block's position too (harmless --
    // the backend never persists a skipped block's difficulty), mirroring
    // the sibling bank-creation flow's own performImport.
    expect(importQuestionsCsv).toHaveBeenCalledWith(
      '7',
      expect.any(File),
      expect.objectContaining({ difficulties: { 1: 'medium', 2: 'medium' } })
    )

    expect(await screen.findByText('1 question(s) skipped:')).toBeInTheDocument()
    expect(screen.getByText(/Question 2 \(line 6\):/)).toBeInTheDocument()
  })

  it('shows the result panel after a successful import, calls onImported, and resets the file picker without closing', async () => {
    const onImported = vi.fn()
    renderPanel({ onImported })

    await selectFile(VALID_TWO_QUESTIONS, 'bank.txt')
    await screen.findByText('What is 2+2?')
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))

    expect(
      await screen.findByText('Imported 1 question(s) into "Midterm Bank".')
    ).toBeInTheDocument()
    expect(onImported).toHaveBeenCalledTimes(1)

    // File picker state is reset (a fresh "no file" state), but the result
    // box itself is still on screen -- this component does not auto-close
    // anything; the caller's own Modal stays open.
    expect(screen.queryByText('What is 2+2?')).not.toBeInTheDocument()
    expect(screen.getByText('Imported 1 question(s) into "Midterm Bank".')).toBeInTheDocument()
  })

  it('switches the template strip, columns, and sample per tab without touching the drop zone', async () => {
    renderPanel()

    expect(screen.getByText('Start from the Blackboard template')).toBeInTheDocument()
    expect(screen.getByText(/Each line: a type code/)).toBeInTheDocument()
    expect(screen.getByText('Drag a file here, or')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'AIKEN' }))

    expect(screen.getByText('Start from the AIKEN template')).toBeInTheDocument()
    expect(screen.getByText(/Each block: question text, options labelled/)).toBeInTheDocument()
    expect(screen.queryByText('Start from the Blackboard template')).not.toBeInTheDocument()
    // The drop zone itself is unaffected by which template tab is active.
    expect(screen.getByText('Drag a file here, or')).toBeInTheDocument()
  })

  it('downloads the active tab\'s template file', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-url')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: 'Blackboard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Download template' }))

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')

    clickSpy.mockRestore()
  })

  it('calls onCancel when Cancel is clicked', async () => {
    const onCancel = vi.fn()
    renderPanel({ onCancel })

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('accepts a file dropped onto the drop zone', async () => {
    renderPanel()

    const file = makeFile(VALID_TWO_QUESTIONS, 'bank.txt')
    const dropZone = screen.getByText('Drag a file here, or').closest('label')
    fireEvent.drop(dropZone, { dataTransfer: { files: [file] } })

    expect(await screen.findByText('What is 2+2?')).toBeInTheDocument()
  })

  describe('duplicate questions', () => {
    const EXISTING = [
      {
        question_text: 'What is 2+2?',
        question_type: 'mc',
        answer_options: [
          { answer_option_id: 1, option_text: '3', default_label: 'A', is_correct: false, is_displayed: true, blank_key: null },
          { answer_option_id: 2, option_text: '4', default_label: 'B', is_correct: true, is_displayed: true, blank_key: null },
        ],
      },
    ]

    it('marks a question already in the bank as skipped, and leaves it out of the import', async () => {
      renderPanel({ existingQuestions: EXISTING })

      await selectFile('MC,,,What is 2+2?,B,3,4\nMC,,,What is 3+3?,B,5,6\n', 'q.csv', 'text/csv')
      await screen.findByText('What is 3+3?')

      expect(screen.getByText('Already in this bank')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Skip question 1' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: 'Skip question 2' })).toHaveAttribute('aria-pressed', 'false')

      fireEvent.click(screen.getByRole('button', { name: 'Import' }))
      fireEvent.click(await screen.findByRole('button', { name: /^Import 1 Question$/ }))

      await waitFor(() => expect(importQuestionsCsv).toHaveBeenCalledTimes(1))
      expect(importQuestionsCsv.mock.calls[0][2].skipPositions).toEqual([1])
    })

    it('lets the user put a duplicate back, and then imports it', async () => {
      renderPanel({ existingQuestions: EXISTING })

      await selectFile('MC,,,What is 2+2?,B,3,4\n', 'q.csv', 'text/csv')
      await screen.findByText('What is 2+2?')

      fireEvent.click(screen.getByRole('button', { name: 'Skip question 1' }))
      expect(screen.getByRole('button', { name: 'Skip question 1' })).toHaveAttribute('aria-pressed', 'false')

      fireEvent.click(screen.getByRole('button', { name: 'Import' }))

      await waitFor(() => expect(importQuestionsCsv).toHaveBeenCalledTimes(1))
      expect(importQuestionsCsv.mock.calls[0][2].skipPositions).toEqual([])
    })

    it('warns without erroring when the text matches but the answers differ', async () => {
      renderPanel({ existingQuestions: EXISTING })

      await selectFile('MC,,,What is 2+2?,B,3,5\n', 'q.csv', 'text/csv')
      await screen.findByText('What is 2+2?')

      expect(
        screen.getByText('A question with this text is already in this bank, with different answers')
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Skip question 1' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('flags a question repeated inside the file, keeping the first copy', async () => {
      renderPanel()

      await selectFile('MC,,,What is 9+9?,B,1,18\nMC,,,What is 9+9?,B,1,18\n', 'q.csv', 'text/csv')
      await screen.findByText('Same question as #1 in this file')

      expect(screen.getByRole('button', { name: 'Skip question 1' })).toHaveAttribute('aria-pressed', 'false')
      expect(screen.getByRole('button', { name: 'Skip question 2' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('does not flag anything when the bank has no matching question', async () => {
      renderPanel({ existingQuestions: EXISTING })

      await selectFile('MC,,,What is 3+3?,B,5,6\n', 'q.csv', 'text/csv')
      await screen.findByText('What is 3+3?')

      expect(screen.getByRole('button', { name: 'Skip question 1' })).toHaveAttribute('aria-pressed', 'false')
      expect(screen.queryByText('Already in this bank')).not.toBeInTheDocument()
    })
  })
})
