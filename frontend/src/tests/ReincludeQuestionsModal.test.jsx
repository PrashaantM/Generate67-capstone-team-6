import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ReincludeQuestionsModal from '../components/exams/ReincludeQuestionsModal'

const CANDIDATES = [
  { exam_question_id: 1, question_id: 10, difficulty: 'easy', marks: 1, is_mandatory: false, question_text: 'What is a loop?' },
  { exam_question_id: 2, question_id: 11, difficulty: 'medium', marks: 2, is_mandatory: true, question_text: 'Explain recursion.' },
]

function renderModal (props = {}) {
  return render(
    <ReincludeQuestionsModal
      open
      candidates={CANDIDATES}
      busy={false}
      onClose={vi.fn()}
      onConfirm={vi.fn()}
      {...props}
    />
  )
}

describe('ReincludeQuestionsModal', () => {
  it('renders nothing when closed', () => {
    renderModal({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders every candidate default-checked', () => {
    renderModal()

    expect(screen.getByText(/What is a loop\?/)).toBeInTheDocument()
    expect(screen.getByText(/Explain recursion\./)).toBeInTheDocument()

    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(2)
    checkboxes.forEach((checkbox) => expect(checkbox).toBeChecked())
  })

  it('passes only the selected ids to onConfirm', () => {
    const onConfirm = vi.fn()
    renderModal({ onConfirm })

    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[1])

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(onConfirm).toHaveBeenCalledWith([10])
  })

  it('calls onClose when Cancel is clicked', () => {
    const onClose = vi.fn()
    renderModal({ onClose })

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalled()
  })

  it('disables the confirm/cancel actions while busy', () => {
    renderModal({ busy: true })

    expect(screen.getByRole('button', { name: 'Applying...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  })

  it('shows a message when there are no reinclude candidates', () => {
    renderModal({ candidates: [] })

    expect(screen.getByText('No previously excluded questions are available.')).toBeInTheDocument()
  })
})
