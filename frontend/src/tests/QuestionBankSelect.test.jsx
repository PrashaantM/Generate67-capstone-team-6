import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import QuestionBankSelect from '../components/exams/QuestionBankSelect'

const BANKS = [
  { bank_id: 1, bank_name: 'Midterm Bank' },
  { bank_id: 2, bank_name: 'Final Bank' },
]

describe('QuestionBankSelect', () => {
  it('shows "Question bank" as the placeholder when nothing is selected', () => {
    render(<QuestionBankSelect banks={BANKS} value="" onChange={vi.fn()} onPreview={vi.fn()} />)

    expect(screen.getByText('Question bank')).toBeInTheDocument()
    expect(screen.queryByLabelText('Clear selected question bank')).not.toBeInTheDocument()
  })

  it('shows a small "Question bank" label above the chosen bank name', () => {
    render(<QuestionBankSelect banks={BANKS} value="1" onChange={vi.fn()} onPreview={vi.fn()} />)

    const labels = screen.getAllByText('Question bank')
    expect(labels).toHaveLength(1)
    expect(screen.getByText('Midterm Bank')).toBeInTheDocument()
  })

  it('lets the user clear the selected bank', () => {
    const onChange = vi.fn()
    render(<QuestionBankSelect banks={BANKS} value="1" onChange={onChange} onPreview={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Clear selected question bank' }))

    expect(onChange).toHaveBeenCalledWith('')
  })

  it('opens the list and selects a bank by clicking its name', () => {
    const onChange = vi.fn()
    render(<QuestionBankSelect banks={BANKS} value="" onChange={onChange} onPreview={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Open question bank list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Final Bank' }))

    expect(onChange).toHaveBeenCalledWith('2')
  })

  it('calls onPreview with the bank id and the clicked element without selecting it', () => {
    const onChange = vi.fn()
    const onPreview = vi.fn()
    render(<QuestionBankSelect banks={BANKS} value="" onChange={onChange} onPreview={onPreview} />)

    fireEvent.click(screen.getByRole('button', { name: 'Open question bank list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preview Midterm Bank' }))

    expect(onPreview).toHaveBeenCalledWith(1, expect.any(HTMLElement))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('uses the clear control to unlink a selected linked bank', () => {
    const onClear = vi.fn()
    render(
      <QuestionBankSelect
        banks={BANKS}
        value="1"
        onChange={vi.fn()}
        onPreview={vi.fn()}
        linkedBankIds={new Set([1])}
        onClear={onClear}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Unlink Midterm Bank' }))

    expect(onClear).toHaveBeenCalledWith(1)
  })

  it('shows a compact unlink control beside every linked bank in the list', () => {
    const onUnlink = vi.fn()
    render(
      <QuestionBankSelect
        banks={BANKS}
        value=""
        onChange={vi.fn()}
        onPreview={vi.fn()}
        linkedBankIds={new Set([1, 2])}
        onUnlink={onUnlink}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open question bank list' }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Final Bank' }))

    expect(onUnlink).toHaveBeenCalledWith(2)
  })
})
