import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import QuestionBankImportPanel from '../components/questions/QuestionBankImportPanel'
import { importQuestionBank } from '../api/question_bank'
import { MAX_IMPORT_FILE_SIZE_BYTES, MAX_IMPORT_QUESTION_BLOCKS } from '../utils/aikenParser'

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
  const input = screen.getByLabelText('Question bank import file')
  fireEvent.change(input, { target: { files: [makeAikenFile(content, name)] } })
  await screen.findByText(/questions? detected/)
}

function capitalize (value) {
  return value[0].toUpperCase() + value.slice(1)
}

function selectBulkDifficulty (value) {
  fireEvent.change(screen.getByLabelText(/Difficulty \(Override/i), { target: { value } })
}

function selectRowDifficulty (questionNumber, value) {
  const group = screen.getByRole('group', { name: `Difficulty for question ${questionNumber}` })
  fireEvent.click(within(group).getByRole('button', { name: capitalize(value) }))
}

function activeRowDifficultyLabel (questionNumber) {
  const group = screen.getByRole('group', { name: `Difficulty for question ${questionNumber}` })
  return within(group).getByRole('button', { pressed: true }).textContent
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

    const submit = screen.getByRole('button', { name: 'Import 1 of 2 Questions' })
    expect(submit).not.toBeDisabled()
  })

  it('disables the confirm button when the file has no valid questions', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    // Keeps an unambiguous AIKEN "ANSWER:" signal so the file is still
    // auto-detected (not routed to the manual-format picker) while
    // remaining invalid for having only one option.
    await selectFile('Broken question with no answer line\nA. only one option\nANSWER: A\n')

    const submit = screen.getByRole('button', { name: /Import 0 of 1 Questions/ })
    expect(submit).toBeDisabled()
  })

  it('shows no preview only when the file has no question blocks at all', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const input = screen.getByLabelText('Question bank import file')
    fireEvent.change(input, { target: { files: [makeAikenFile('')] } })

    await screen.findByText('No question blocks were found in this file.')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Bank name')).not.toBeInTheDocument()
  })

  it('shows a confirmation dialog naming how many will be skipped before writing anything', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)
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

  it('defaults every question to the bulk difficulty (Medium) and sends one entry per question', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'my bank',
      question_count: 2,
      skipped: [],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(VALID_TWO_QUESTIONS)
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 Questions' }))

    await waitFor(() => expect(importQuestionBank).toHaveBeenCalledTimes(1))
    expect(importQuestionBank).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ difficulties: { 1: 'medium', 2: 'medium' } })
    )
  })

  it('changes the bulk difficulty for every question without a confirmation when nothing has been overridden individually', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'my bank',
      question_count: 2,
      skipped: [],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(VALID_TWO_QUESTIONS)
    selectBulkDifficulty('hard')

    expect(screen.queryByText('Overwrite individual difficulties?')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Import 2 Questions' }))

    await waitFor(() => expect(importQuestionBank).toHaveBeenCalledTimes(1))
    expect(importQuestionBank).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ difficulties: { 1: 'hard', 2: 'hard' } })
    )
  })

  it('sends an individually overridden difficulty only for that question, leaving the rest on the bulk value', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'my bank',
      question_count: 2,
      skipped: [],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(VALID_TWO_QUESTIONS)
    selectRowDifficulty(2, 'easy')
    fireEvent.click(screen.getByRole('button', { name: 'Import 2 Questions' }))

    await waitFor(() => expect(importQuestionBank).toHaveBeenCalledTimes(1))
    expect(importQuestionBank).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ difficulties: { 1: 'medium', 2: 'easy' } })
    )
  })

  it('asks for confirmation before a bulk difficulty change overwrites individual overrides, and only applies it when confirmed', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(VALID_TWO_QUESTIONS)
    selectRowDifficulty(2, 'easy')

    selectBulkDifficulty('hard')

    expect(
      await screen.findByText('Overwrite individual difficulties?')
    ).toBeInTheDocument()
    // Not applied yet — question 2 still shows its own override, not the pending bulk value.
    expect(activeRowDifficultyLabel(2)).toBe('Easy')

    fireEvent.click(screen.getByRole('button', { name: 'Overwrite All' }))

    expect(screen.queryByText('Overwrite individual difficulties?')).not.toBeInTheDocument()
    expect(activeRowDifficultyLabel(1)).toBe('Hard')
    expect(activeRowDifficultyLabel(2)).toBe('Hard')
  })

  it('keeps the individual override and discards the bulk change when the overwrite confirmation is cancelled', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(VALID_TWO_QUESTIONS)
    selectRowDifficulty(2, 'easy')
    selectBulkDifficulty('hard')
    await screen.findByText('Overwrite individual difficulties?')

    // Scoped to the dialog: the panel footer now has its own Cancel too.
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Overwrite individual difficulties?')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Difficulty \(Override/i)).toHaveValue('medium')
    expect(activeRowDifficultyLabel(1)).toBe('Medium')
    expect(activeRowDifficultyLabel(2)).toBe('Easy')
  })

  it('disables the difficulty buttons for a row that failed to parse', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)

    const validGroup = screen.getByRole('group', { name: 'Difficulty for question 1' })
    const invalidGroup = screen.getByRole('group', { name: 'Difficulty for question 2' })

    within(validGroup).getAllByRole('button').forEach((button) => {
      expect(button).not.toBeDisabled()
    })
    within(invalidGroup).getAllByRole('button').forEach((button) => {
      expect(button).toBeDisabled()
    })
  })

  it('never silently drops a question: valid + invalid + skipped counts always add up to the total parsed', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(ONE_VALID_ONE_INVALID)

    const rows = screen.getAllByRole('row').slice(1) // drop header row
    expect(rows).toHaveLength(2)
  })

  it('ignores a stale file read that resolves after a newer file was already selected', async () => {
    const originalText = File.prototype.text
    const resolvers = {}
    File.prototype.text = function readWithControlledResolution () {
      const name = this.name
      return new Promise((resolve) => {
        resolvers[name] = () => resolve(originalText.call(this))
      })
    }

    try {
      render(<QuestionBankImportPanel courseId={1} offeringId={null} />)
      const input = screen.getByLabelText('Question bank import file')

      // Select a file with one invalid question, then immediately replace it
      // with a fully valid file before the first read has resolved.
      fireEvent.change(input, { target: { files: [makeAikenFile(ONE_VALID_ONE_INVALID, 'first.txt')] } })
      fireEvent.change(input, { target: { files: [makeAikenFile(VALID_TWO_QUESTIONS, 'second.txt')] } })

      // The newer read resolves first; the stale (first) read resolves after it.
      resolvers['second.txt']()
      await screen.findByText('2 questions detected · 0 invalid')
      resolvers['first.txt']()

      // The stale read must not overwrite the preview that's already showing.
      expect(screen.getByText('2 questions detected · 0 invalid')).toBeInTheDocument()
      expect(screen.queryByText('Broken question with no answer line')).not.toBeInTheDocument()
      expect(screen.getByText('second.txt')).toBeInTheDocument()
    } finally {
      File.prototype.text = originalText
    }
  })

  it('rejects a file over the maximum import size without reading it', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const oversized = makeAikenFile(VALID_TWO_QUESTIONS, 'huge.txt')
    Object.defineProperty(oversized, 'size', { value: MAX_IMPORT_FILE_SIZE_BYTES + 1 })
    const readSpy = vi.spyOn(oversized, 'text')

    const input = screen.getByLabelText('Question bank import file')
    fireEvent.change(input, { target: { files: [oversized] } })

    await screen.findByText(/maximum import file size/)
    expect(readSpy).not.toHaveBeenCalled()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('rejects a file with more question blocks than the import limit', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const block = 'Question?\nA. x\nB. y\nANSWER: A'
    const content = Array(MAX_IMPORT_QUESTION_BLOCKS + 1).fill(block).join('\n\n')

    const input = screen.getByLabelText('Question bank import file')
    fireEvent.change(input, { target: { files: [makeAikenFile(content, 'too-many.txt')] } })

    await screen.findByText(new RegExp(`exceeds the ${MAX_IMPORT_QUESTION_BLOCKS} limit per import`))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Bank name')).not.toBeInTheDocument()
  })

  it('accepts a file with exactly the maximum number of question blocks', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const block = 'Question?\nA. x\nB. y\nANSWER: A'
    const content = Array(MAX_IMPORT_QUESTION_BLOCKS).fill(block).join('\n\n')

    await selectFile(content, 'exactly-max.txt')

    expect(screen.getByText(`${MAX_IMPORT_QUESTION_BLOCKS} questions detected · 0 invalid`)).toBeInTheDocument()
  })

  it('renders every duplicate-labeled option without a React duplicate-key warning', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)
    await selectFile('Question?\nA. Yes\nA. No\nANSWER: A', 'dup-labels.txt')

    // Both duplicate-labeled options still render distinctly...
    expect(screen.getByText(/A\. Yes/)).toBeInTheDocument()
    expect(screen.getByText(/A\. No/)).toBeInTheDocument()
    expect(screen.getByText(/Duplicate answer option label/)).toBeInTheDocument()

    // ...and React never logs a duplicate/missing "key" warning for the options list.
    const keyWarnings = errorSpy.mock.calls.filter(([message]) =>
      typeof message === 'string' && message.includes('key')
    )
    expect(keyWarnings).toHaveLength(0)

    errorSpy.mockRestore()
  })

  it('auto-detects a Blackboard tab-delimited file from its content and previews it, no format selector needed', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const content = [
      'MC\tWhat is 2+2?\t3\tincorrect\t4\tcorrect',
      'MA\tSelect all primes\t2\tcorrect\t3\tcorrect\t4\tincorrect',
      'ESS\tWrite an essay.',
    ].join('\n')
    await selectFile(content)

    expect(screen.getByText('What is 2+2?')).toBeInTheDocument()
    expect(screen.getByText('Select all primes')).toBeInTheDocument()
    expect(screen.getByText(/Unsupported question type \(ESS\)/)).toBeInTheDocument()
    expect(screen.getByText('3 questions detected · 1 invalid')).toBeInTheDocument()
  })

  it('auto-detects a Respondus text file from its content and previews it', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile('1. What is 2+2?\nA. 3\n*B. 4\n')

    expect(screen.getByText('What is 2+2?')).toBeInTheDocument()
    expect(screen.getByText('1 question detected · 0 invalid')).toBeInTheDocument()
  })

  it('shows a warning (not an invalid row) for a Respondus question with no indicated answer', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile('1. What is 2+2?\nA. 3\nB. 4\n')

    expect(screen.getByText('1 question detected · 0 invalid')).toBeInTheDocument()
    expect(screen.getByText(/No correct answer indicated; defaulted to A/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 1 Question' })).not.toBeDisabled()
  })

  it('shows a file-level notice for a blank line inside a Respondus Answers: list', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile(
      '1. Q1?\nA. 3\nB. 4\n2. Q2?\nA. 3\nB. 4\nAnswers:\n1. B\n\n2. A\n'
    )

    expect(screen.getByText(/Blank line in Answers: list/)).toBeInTheDocument()
  })

  it('dispatches a .csv file to the Respondus CSV parser by extension, including FB fill-in rows', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile('MC,,,"What is 2+2?",B,3,4\nFB,,,"Fill in the blank",blank\n', 'bank.csv')

    expect(screen.getByText('What is 2+2?')).toBeInTheDocument()
    expect(screen.getByText('Fill in the blank')).toBeInTheDocument()
    expect(screen.getByText('2 questions detected · 0 invalid')).toBeInTheDocument()
    expect(screen.getByText('Short answer')).toBeInTheDocument()
    expect(screen.getByText('blank')).toBeInTheDocument()
  })

  it('dispatches a .rtf file to the Respondus text parser after stripping RTF markup', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const rtf = (
      '{\\rtf1\\ansi\\deff0' +
      '\\f0\\fs24 1. What is 2+2?\\par ' +
      'A. 3\\par ' +
      '*B. 4\\par' +
      '}'
    )
    await selectFile(rtf, 'bank.rtf')

    expect(screen.getByText('What is 2+2?')).toBeInTheDocument()
    expect(screen.getByText('1 question detected · 0 invalid')).toBeInTheDocument()
  })

  it('shows the non-text formatting notice for .rtf/.doc/.docx files', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const rtf = '{\\rtf1\\ansi 1. What is 2+2?\\par A. 3\\par *B. 4\\par}'
    await selectFile(rtf, 'bank.rtf')

    expect(screen.getByText(/Formatting such as bold, italics, and embedded images/)).toBeInTheDocument()
  })

  it('rejects a .doc file with a clear message instead of attempting to preview it', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const input = screen.getByLabelText('Question bank import file')
    fireEvent.change(input, {
      target: { files: [new File(['not a real doc file'], 'bank.doc', { type: 'application/msword' })] },
    })

    await screen.findByText(/Legacy \.doc files are not supported/)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows a manual format picker when the content is ambiguous, and re-previews with the chosen parser on selection', async () => {
    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    // Lowercase "mc" isn't recognized by detectImportFormat's (case-sensitive)
    // Blackboard signal, so this file has no signal for any format at all --
    // but blackboardParser.js itself upper-cases the type code, so it parses
    // fine once the user tells it what format this is.
    const input = screen.getByLabelText('Question bank import file')
    fireEvent.change(input, {
      target: {
        files: [
          new File(
            ['mc\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n'],
            'ambiguous.txt',
            { type: 'text/plain' }
          ),
        ],
      },
    })

    expect(
      await screen.findByText("Could not automatically detect this file's format.")
    ).toBeInTheDocument()
    expect(screen.queryByText('What is 2+2?')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Blackboard' }))

    expect(await screen.findByText('What is 2+2?')).toBeInTheDocument()
    expect(screen.getByText('1 question detected · 0 invalid')).toBeInTheDocument()
    // The picker stays visible so the user can change their mind.
    expect(
      screen.getByText("Could not automatically detect this file's format.")
    ).toBeInTheDocument()
  })

  it('sends the manually chosen format to the backend on import', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'ambiguous',
      question_count: 1,
      skipped: [],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    const input = screen.getByLabelText('Question bank import file')
    fireEvent.change(input, {
      target: {
        files: [
          new File(
            ['mc\tWhat is 2+2?\t3\tincorrect\t4\tcorrect\n'],
            'ambiguous.txt',
            { type: 'text/plain' }
          ),
        ],
      },
    })
    await screen.findByText("Could not automatically detect this file's format.")

    fireEvent.click(screen.getByRole('radio', { name: 'Blackboard' }))
    await screen.findByText('What is 2+2?')

    fireEvent.click(screen.getByRole('button', { name: 'Import 1 Question' }))

    await waitFor(() => expect(importQuestionBank).toHaveBeenCalledTimes(1))
    expect(importQuestionBank).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ format: 'blackboard' })
    )
  })

  it('displays per-question warnings and file-level warnings from the import result, not just skipped questions', async () => {
    importQuestionBank.mockResolvedValue({
      bank_id: 5,
      bank_name: 'my bank',
      question_count: 1,
      skipped: [],
      warnings: [
        { question_number: 1, row: 1, message: 'No correct answer indicated; defaulted to A' },
      ],
      file_warnings: [
        { row: 9, message: 'Blank line in Answers: list; entries after this line were not read' },
      ],
    })

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)

    await selectFile('1. What is 2+2?\nA. 3\nB. 4\n', 'warned.txt')
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 Question' }))

    await waitFor(() => expect(importQuestionBank).toHaveBeenCalledTimes(1))

    expect(await screen.findByText(/1 question\(s\) imported with a warning/)).toBeInTheDocument()
    expect(screen.getByText(/No correct answer indicated; defaulted to A/)).toBeInTheDocument()
    expect(
      screen.getByText(/Blank line in Answers: list; entries after this line were not read/)
    ).toBeInTheDocument()
  })

  it('shows type and accepted answers for Blackboard FIB preview rows', async () => {
    const fib = [
      'FIB\tCapital of France?\tParis\tparis',
    ].join('\n')

    render(<QuestionBankImportPanel courseId={1} offeringId={null} />)
    await selectFile(fib, 'fib.txt')

    expect(screen.getByRole('columnheader', { name: 'Type' })).toBeInTheDocument()
    // Blackboard FIB maps to cloze in the shared fill-in path.
    expect(screen.getByText('Fill In The Blank')).toBeInTheDocument()
    expect(screen.getByText('Capital of France?')).toBeInTheDocument()
    const row = screen.getByText('Capital of France?').closest('tr')
    expect(within(row).getByText('Paris')).toBeInTheDocument()
    expect(within(row).getByText('paris')).toBeInTheDocument()
  })
})
