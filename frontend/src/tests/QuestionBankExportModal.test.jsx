import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchQuestions } from '../api/client'
import QuestionBankExportModal from '../components/questions/QuestionBankExportModal'

vi.mock('../api/client', () => ({
  fetchQuestions: vi.fn(),
  downloadQuestionBankExport: vi.fn(),
}))

function mcQuestion (correctCount = 1) {
  const options = [
    { option_text: 'A', is_correct: correctCount >= 1 },
    { option_text: 'B', is_correct: correctCount >= 2 },
  ]
  return { question_id: Math.random(), answer_options: options }
}

// What a written answer is compared against: a hidden option row rather than a
// lettered choice, which is how the backend's builders read them too.
function acceptedAnswer (text) {
  return { option_text: text, is_correct: true, is_displayed: false }
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchQuestions.mockResolvedValue({ data: [mcQuestion(), mcQuestion()] })
})

describe('QuestionBankExportModal', () => {
  it('does not render when closed', () => {
    render(<QuestionBankExportModal open={false} onClose={vi.fn()} bankIds={['7']} />)

    expect(screen.queryByText('Export Question Bank')).not.toBeInTheDocument()
  })

  it('loads a preview count for the default AIKEN/active selection', async () => {
    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)

    expect(await screen.findByText('2 questions will be exported in AIKEN format.')).toBeInTheDocument()
    expect(fetchQuestions).toHaveBeenCalledWith('7', 'active')
  })

  it('warns about AIKEN-skipped questions with more than one correct answer', async () => {
    fetchQuestions.mockResolvedValue({ data: [mcQuestion(1), mcQuestion(2)] })

    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)

    expect(
      await screen.findByText(/1 of 2 questions will be exported in AIKEN format/)
    ).toBeInTheDocument()
    expect(screen.getByText(/1 skipped/)).toBeInTheDocument()
    expect(screen.getByText(/multiple correct answers/)).toBeInTheDocument()
  })

  it('warns that only AIKEN drops written answers, and exports them elsewhere', async () => {
    /**
     * Every format but AIKEN has a fill-in type code of its own, so a written
     * answer is exported rather than dropped -- see is_export_supported in the
     * backend's question_export_builders.
     */
    fetchQuestions.mockResolvedValue({
      data: [
        mcQuestion(1),
        {
          question_id: 2,
          question_type: 'short_answer',
          answer_options: [acceptedAnswer('photosynthesis')],
        },
        {
          question_id: 3,
          question_type: 'cloze',
          answer_options: [acceptedAnswer('mitochondria')],
        },
      ],
    })

    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)

    expect(
      await screen.findByText(/1 of 3 questions will be exported in AIKEN format/)
    ).toBeInTheDocument()
    expect(screen.getByText(/2 skipped/)).toBeInTheDocument()
    expect(
      screen.getByText(/short answer or fill in the blank \(not supported by AIKEN\)/)
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'blackboard' } })

    expect(
      await screen.findByText('3 questions will be exported in Blackboard format.')
    ).toBeInTheDocument()
  })

  it('counts a written answer with nothing accepted as skipped outside AIKEN', async () => {
    /**
     * Blackboard's SR line and Respondus' Type: F block are both made of
     * accepted answers, so all three of those formats drop a written question
     * that has none stored. Counted as zero, the preview promised to export
     * questions the downloaded file then came back without.
     */
    fetchQuestions.mockResolvedValue({
      data: [
        mcQuestion(1),
        { question_id: 2, question_type: 'short_answer', answer_options: [] },
        {
          question_id: 3,
          question_type: 'cloze',
          answer_options: [acceptedAnswer('mitochondria')],
        },
      ],
    })

    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)
    fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'blackboard' } })

    expect(
      await screen.findByText(/2 of 3 questions will be exported in Blackboard format/)
    ).toBeInTheDocument()
    expect(screen.getByText(/1 skipped/)).toBeInTheDocument()
    expect(
      screen.getByText(
        /short answer or fill in the blank \(no accepted answers to export\)/
      )
    ).toBeInTheDocument()
  })

  it('does not warn about multi-answer questions for Blackboard', async () => {
    fetchQuestions.mockResolvedValue({ data: [mcQuestion(2)] })

    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)
    fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'blackboard' } })

    expect(
      await screen.findByText('1 question will be exported in Blackboard format.')
    ).toBeInTheDocument()
  })

  it('only shows the extension picker for Respondus and Printable', async () => {
    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)
    await screen.findByText(/will be exported/)

    expect(screen.queryByLabelText('File type')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'respondus' } })
    expect(screen.getByLabelText('File type')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'printable' } })
    expect(screen.getByLabelText('File type')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: '.pdf' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: '.csv' })).not.toBeInTheDocument()
  })

  it('never skips short_answer/cloze questions for Printable', async () => {
    fetchQuestions.mockResolvedValue({
      data: [
        mcQuestion(2),
        { question_id: 2, question_type: 'short_answer', answer_options: [] },
        { question_id: 3, question_type: 'cloze', answer_options: [] },
      ],
    })

    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)
    fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'printable' } })

    expect(
      await screen.findByText('3 questions will be exported in Printable (PDF/Docx) format.')
    ).toBeInTheDocument()
  })

  it('refetches the preview when the status filter changes', async () => {
    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)
    await waitFor(() => expect(fetchQuestions).toHaveBeenCalledWith('7', 'active'))

    fireEvent.change(screen.getByLabelText('Questions'), { target: { value: 'archived' } })

    await waitFor(() => expect(fetchQuestions).toHaveBeenCalledWith('7', 'archived'))
  })

  it('disables Confirm & Export when every question would be skipped', async () => {
    fetchQuestions.mockResolvedValue({
      data: [
        { question_id: 1, question_type: 'short_answer', answer_options: [] },
        { question_id: 2, question_type: 'cloze', answer_options: [] },
      ],
    })

    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)

    expect(
      await screen.findByText(/0 of 2 questions will be exported/)
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm & Export' })).toBeDisabled()
  })

  it('disables Confirm & Export when there are no matching questions', async () => {
    fetchQuestions.mockResolvedValue({ data: [] })

    render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7']} />)

    expect(await screen.findByText('No questions match this selection.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm & Export' })).toBeDisabled()
  })

  describe('bulk export across multiple banks', () => {
    it('titles the modal for a multi-bank export and fetches a preview per bank', async () => {
      render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7', '8']} />)

      expect(screen.getByText('Export All Question Banks')).toBeInTheDocument()
      await waitFor(() => expect(fetchQuestions).toHaveBeenCalledWith('7', 'active'))
      await waitFor(() => expect(fetchQuestions).toHaveBeenCalledWith('8', 'active'))
    })

    it('aggregates the question count across every bank in the preview', async () => {
      render(<QuestionBankExportModal open onClose={vi.fn()} bankIds={['7', '8']} />)

      expect(
        await screen.findByText('4 questions will be exported in AIKEN format across 2 question banks.')
      ).toBeInTheDocument()
      expect(
        screen.getByText(
          'Every bank with at least one exportable question will be downloaded together as one zip file. Empty banks are skipped.'
        )
      ).toBeInTheDocument()
    })
  })
})
