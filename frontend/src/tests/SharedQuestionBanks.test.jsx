import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchSharedWithMe, duplicateQuestionBank } from '../api/question_bank'
import { fetchCourses, fetchCourseOfferings } from '../api/courses'
import { useAuth } from '../context/AuthContext'
import SharedQuestionBanks from '../pages/SharedQuestionBanks'

vi.mock('../api/question_bank', () => ({
  fetchSharedWithMe: vi.fn(),
  duplicateQuestionBank: vi.fn(),
}))

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}))

const VIEW_BANK = {
  bank_id: 1,
  bank_name: 'View Only Bank',
  description: 'A shared bank',
  question_count: 3,
  permission: 'view',
}

const COPY_BANK = {
  bank_id: 2,
  bank_name: 'Copyable Bank',
  description: '',
  question_count: 5,
  permission: 'copy',
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/shared-question-banks']}>
      <Routes>
        <Route path="/shared-question-banks" element={<SharedQuestionBanks />} />
        <Route path="/banks/:bankId" element={<div>Bank Detail Page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuth.mockReturnValue({ user: { user_id: 1 } })
  fetchSharedWithMe.mockResolvedValue({ data: [] })
  fetchCourses.mockResolvedValue({ data: [] })
  fetchCourseOfferings.mockResolvedValue({ data: [] })
  duplicateQuestionBank.mockResolvedValue({ data: { bank_id: 99 } })
})

describe('SharedQuestionBanks', () => {
  it('shows an empty state when nothing has been shared', async () => {
    renderPage()

    expect(await screen.findByText('Nothing shared with you yet')).toBeInTheDocument()
  })

  it('lists shared banks with their permission badge', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [VIEW_BANK, COPY_BANK] })

    renderPage()

    expect(await screen.findByText('View Only Bank')).toBeInTheDocument()
    expect(screen.getByText('View only')).toBeInTheDocument()
    expect(screen.getByText('Copyable Bank')).toBeInTheDocument()
    expect(screen.getByText('Copy')).toBeInTheDocument()
  })

  it('only shows "Copy to My Course" for copy/edit/manage permission, not view', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [VIEW_BANK, COPY_BANK] })

    renderPage()
    await screen.findByText('View Only Bank')

    const copyButtons = screen.getAllByRole('button', { name: 'Copy to My Course' })
    expect(copyButtons).toHaveLength(1)
  })

  it('navigates to the bank detail page when Open is clicked', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [VIEW_BANK] })

    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    expect(await screen.findByText('Bank Detail Page')).toBeInTheDocument()
  })

  it('copies a shared bank into a course the user owns', async () => {
    fetchSharedWithMe.mockResolvedValue({ data: [COPY_BANK] })
    fetchCourses.mockResolvedValue({
      data: [
        { course_id: 10, course_name: 'My Course', course_code: 'CS101', created_by_user_id: 1, status: 'active' },
        { course_id: 20, course_name: 'Other Course', course_code: 'CS999', created_by_user_id: 2, status: 'active' },
      ],
    })

    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Copy to My Course' }))

    const courseSelect = await screen.findByLabelText('Target course')
    expect(screen.getByText('My Course (CS101)')).toBeInTheDocument()
    expect(screen.queryByText('Other Course (CS999)')).not.toBeInTheDocument()

    fireEvent.change(courseSelect, { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))

    await waitFor(() =>
      expect(duplicateQuestionBank).toHaveBeenCalledWith(2, {
        targetCourseId: 10,
        targetOfferingId: null,
        newName: '',
      })
    )
  })
})
