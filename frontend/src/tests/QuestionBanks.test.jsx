// This file is created for implementing Question Bank UI
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchQuestionBanks, createQuestionBank } from '../api/question_bank'
import QuestionBanks from '../pages/QuestionBanks'

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
  createQuestionBank: vi.fn(),
}))

const BANK = { bank_id: 1, bank_name: 'Midterm Bank', course_id: 1 }

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/courses/1/banks']}>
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
  })

  it('navigates to bank detail page on click', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    renderPage()
    fireEvent.click(await screen.findByText('Midterm Bank'))
    expect(await screen.findByText('Bank Detail Page')).toBeInTheDocument()
  })

  it('creates a question bank and adds it to the list', async () => {
    const newBank = { bank_id: 2, bank_name: 'Final Bank', course_id: 1 }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    createQuestionBank.mockResolvedValue({ data: newBank })
    renderPage()
    await screen.findByText('Midterm Bank')
    fireEvent.click(screen.getByRole('button', { name: '+ New Question Bank' }))
    fireEvent.change(screen.getByPlaceholderText('Bank Name'), { target: { value: 'Final Bank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText('Final Bank')).toBeInTheDocument()
  })
})
