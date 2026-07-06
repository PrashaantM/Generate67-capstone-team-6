// This file is created for implementing Question Bank UI
import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fetchQuestionBanks,
  createQuestionBank,
  updateQuestionBank,
  updateBankStatus,
  deleteQuestionBank,
} from '../api/question_bank'
import QuestionBanks from '../pages/QuestionBanks'

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
  createQuestionBank: vi.fn(),
  updateQuestionBank: vi.fn(),
  updateBankStatus: vi.fn(),
  deleteQuestionBank: vi.fn(),
}))

const BANK = { bank_id: 1, bank_name: 'Midterm Bank', course_id: 1, status: 'active' }

function renderPage(initialEntry = '/courses/1/banks') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/courses/:courseId/banks" element={<QuestionBanks />} />
        <Route path="/banks/:bankId" element={<div>Bank Detail Page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => vi.clearAllMocks())

describe('QuestionBanks page', () => {
  it('renders bank list after loading', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    renderPage()
    expect(await screen.findByText('Midterm Bank')).toBeInTheDocument()
    expect(fetchQuestionBanks).toHaveBeenCalledWith('1')
  })

  it('refetches when the courseId route param changes', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    render(
      <MemoryRouter initialEntries={['/courses/1/banks']}>
        <Routes>
          <Route
            path="/courses/:courseId/banks"
            element={(
              <>
                <Link to="/courses/2/banks">Switch course</Link>
                <QuestionBanks />
              </>
            )}
          />
        </Routes>
      </MemoryRouter>
    )
    await screen.findByText('Midterm Bank')
    expect(fetchQuestionBanks).toHaveBeenCalledWith('1')

    fireEvent.click(screen.getByText('Switch course'))

    await waitFor(() => {
      expect(fetchQuestionBanks).toHaveBeenCalledWith('2')
    })
  })

  it('shows a backend error message when loading fails', async () => {
    fetchQuestionBanks.mockRejectedValue({
      response: { data: { detail: 'Course not found' } },
    })
    renderPage()
    expect(await screen.findByText('Course not found')).toBeInTheDocument()
  })

  it('navigates to bank detail page on click', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    renderPage()
    fireEvent.click(await screen.findByText('Midterm Bank'))
    expect(await screen.findByText('Bank Detail Page')).toBeInTheDocument()
  })

  it('creates a question bank and adds it to the list', async () => {
    const newBank = { bank_id: 2, bank_name: 'Final Bank', course_id: 1, status: 'active' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    createQuestionBank.mockResolvedValue({ data: newBank })
    renderPage()
    await screen.findByText('Midterm Bank')
    fireEvent.click(screen.getByRole('button', { name: '+ New Question Bank' }))
    fireEvent.change(screen.getByPlaceholderText('Bank Name'), { target: { value: 'Final Bank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      expect(createQuestionBank).toHaveBeenCalledWith({
        course_id: 1,
        bank_name: 'Final Bank',
        description: '',
      })
    })

    expect(await screen.findByText('Final Bank')).toBeInTheDocument()
  })

  it('shows a backend error message when creation fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    createQuestionBank.mockRejectedValue({
      response: { data: { detail: 'Bank name already exists' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')
    fireEvent.click(screen.getByRole('button', { name: '+ New Question Bank' }))
    fireEvent.change(screen.getByPlaceholderText('Bank Name'), { target: { value: 'Dup Bank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    expect(await screen.findByText('Bank name already exists')).toBeInTheDocument()
  })

  it('edits a question bank', async () => {
    const updated = { bank_id: 1, bank_name: 'Renamed Bank', course_id: 1, status: 'active' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateQuestionBank.mockResolvedValue({ data: updated })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const nameInput = screen.getByDisplayValue('Midterm Bank')
    fireEvent.change(nameInput, { target: { value: 'Renamed Bank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(updateQuestionBank).toHaveBeenCalledWith(1, '1', {
        bank_name: 'Renamed Bank',
        description: '',
      })
    })

    expect(await screen.findByText('Renamed Bank')).toBeInTheDocument()
  })

  it('shows a backend error message when editing fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateQuestionBank.mockRejectedValue({
      response: { data: { detail: 'Update failed' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Update failed')).toBeInTheDocument()
  })

  it('archives an active bank', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateBankStatus.mockResolvedValue({ data: { ...BANK, status: 'archived' } })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))

    await waitFor(() => {
      expect(updateBankStatus).toHaveBeenCalledWith(1, '1', 'archived')
    })

    expect(await screen.findByRole('button', { name: 'Activate' })).toBeInTheDocument()
  })

  it('shows a backend error message when status update fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateBankStatus.mockRejectedValue({
      response: { data: { detail: 'Status update rejected' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))

    expect(await screen.findByText('Status update rejected')).toBeInTheDocument()
  })

  it('deletes a bank after confirmation', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    deleteQuestionBank.mockResolvedValue({})
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await screen.findByText('Delete Question Bank')
    const dialogDeleteButton = screen.getAllByRole('button', { name: 'Delete' }).at(-1)
    fireEvent.click(dialogDeleteButton)

    await waitFor(() => {
      expect(deleteQuestionBank).toHaveBeenCalledWith(1, '1')
    })

    await waitFor(() => {
      expect(screen.queryByText('Midterm Bank')).not.toBeInTheDocument()
    })
  })

  it('shows a backend error message when delete fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    deleteQuestionBank.mockRejectedValue({
      response: { data: { detail: 'Cannot delete bank with questions' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await screen.findByText('Delete Question Bank')
    const dialogDeleteButton = screen.getAllByRole('button', { name: 'Delete' }).at(-1)
    fireEvent.click(dialogDeleteButton)

    expect(await screen.findByText('Cannot delete bank with questions')).toBeInTheDocument()
  })
})
