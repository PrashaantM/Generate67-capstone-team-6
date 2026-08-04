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
  duplicateQuestionBank,
  fetchOfferingBanks,
  assignBankToOffering,
  removeBankFromOffering,
  fetchBankShares,
  importQuestionBank,
} from '../api/question_bank'
import { fetchCourse, fetchCourseOfferings, fetchCourses } from '../api/courses'
import { useAuth } from '../context/AuthContext'
import QuestionBanks from '../pages/QuestionBanks'

vi.mock('../api/question_bank', () => ({
  fetchQuestionBanks: vi.fn(),
  createQuestionBank: vi.fn(),
  updateQuestionBank: vi.fn(),
  updateBankStatus: vi.fn(),
  deleteQuestionBank: vi.fn(),
  duplicateQuestionBank: vi.fn(),
  fetchOfferingBanks: vi.fn(),
  assignBankToOffering: vi.fn(),
  removeBankFromOffering: vi.fn(),
  fetchBankShares: vi.fn(),
  importQuestionBank: vi.fn(),
  addBankShare: vi.fn(),
  updateBankShare: vi.fn(),
  removeBankShare: vi.fn(),
}))

vi.mock('../api/courses', () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  fetchCourses: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}))

const BANK = {
  bank_id: 1,
  bank_name: 'Midterm Bank',
  course_id: 1,
  status: 'active',
  created_by_user_id: 1,
  can_edit: true,
  can_copy: true,
  can_manage_shares: true,
  can_delete_bank: true,
}

// Copy/Archive/Delete live behind a card's "More actions" (⋮) menu -- open
// it before asserting on or clicking any of those items. Assumes there's
// only one such trigger on screen (true for these single-bank tests).
function openBankMenu () {
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
}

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

beforeEach(() => {
  vi.clearAllMocks()
  fetchCourse.mockResolvedValue({ data: { course_id: 1, status: 'active' } })
  fetchCourseOfferings.mockResolvedValue({ data: [] })
  fetchOfferingBanks.mockResolvedValue([])
  fetchCourses.mockResolvedValue({ data: [] })
  duplicateQuestionBank.mockResolvedValue({ data: { bank_id: 99 } })
  importQuestionBank.mockResolvedValue({
    bank_id: 99,
    bank_name: 'Course Import',
    question_count: 1,
    skipped: [],
  })
  fetchBankShares.mockResolvedValue({ data: [] })
  useAuth.mockReturnValue({ user: { user_id: 1 } })
})

describe('QuestionBanks breadcrumb', () => {
  it('shows Courses > Question Banks when no offeringId is in the URL', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    renderPage('/courses/1/banks')
    await screen.findByText('Midterm Bank')

    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
    expect(screen.getByText('Question Banks', { selector: 'span' })).toBeInTheDocument()
  })

  it('shows Courses > Offering > Question Banks when offeringId is in the URL', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchCourseOfferings.mockResolvedValue({
      data: [{ offering_id: 1, term: 'Fall', year: 2026, section: 'A' }],
    })
    renderPage('/courses/1/banks?offeringId=1')
    await screen.findByText('Midterm Bank')

    expect(fetchCourseOfferings).toHaveBeenCalledWith('1')
    expect(screen.getByRole('link', { name: 'Fall 2026 · Section A' })).toHaveAttribute(
      'href',
      '/courses/1?offering=1'
    )
  })
})

describe('QuestionBanks page', () => {
  it('renders bank list after loading', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    renderPage()
    expect(await screen.findByText('Midterm Bank')).toBeInTheDocument()
    expect(fetchQuestionBanks).toHaveBeenCalledWith('1')
  })

  it('disables New Question Bank and shows a notice when the course is archived', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchCourse.mockResolvedValue({ data: { course_id: 1, status: 'archived' } })
    renderPage()

    await screen.findByText('Midterm Bank')
    expect(await screen.findByText('Archived course cannot be edited')).toBeInTheDocument()
    expect(screen.getByText('+ New Question Bank')).toBeDisabled()
  })

  it('does not show the archived notice for an active course', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    renderPage()

    await screen.findByText('Midterm Bank')
    expect(screen.queryByText('Archived course cannot be edited')).not.toBeInTheDocument()
    expect(screen.getByText('+ New Question Bank')).not.toBeDisabled()
  })

  it('renders the question count for each bank', async () => {
    fetchQuestionBanks.mockResolvedValue({
      data: [{ ...BANK, question_count: 4 }],
    })
    renderPage()
    expect(await screen.findByText('4 questions')).toBeInTheDocument()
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

  it('ignores a stale offering-assignment response when the offering changes quickly', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    const resolvers = {}
    fetchOfferingBanks.mockImplementation((offeringId) => new Promise((resolve) => {
      resolvers[offeringId] = () => resolve(offeringId === '10' ? [BANK] : [])
    }))

    render(
      <MemoryRouter initialEntries={['/courses/1/banks?offeringId=10']}>
        <Routes>
          <Route
            path="/courses/:courseId/banks"
            element={(
              <>
                <Link to="/courses/1/banks?offeringId=20">Switch offering</Link>
                <QuestionBanks />
              </>
            )}
          />
        </Routes>
      </MemoryRouter>
    )
    await screen.findByText('Midterm Bank')

    // Navigate away from offering 10 before its fetchOfferingBanks(10) call
    // (which will resolve as "assigned") has resolved.
    fireEvent.click(screen.getByText('Switch offering'))

    // Offering 20's response ("not assigned") arrives first; offering 10's
    // stale "assigned" response arrives after.
    resolvers['20']()
    await waitFor(() => expect(screen.getByText('Not assigned')).toBeInTheDocument())
    resolvers['10']()

    // Give the stale response's state update a chance to land before
    // asserting it never took effect.
    await waitFor(() => expect(screen.getByText('Not assigned')).toBeInTheDocument())
    expect(screen.queryByText('Assigned to this offering')).not.toBeInTheDocument()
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

  it('shows exact duplicate question bank message when creation fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    createQuestionBank.mockRejectedValue({
      response: { data: { detail: 'A question bank with this name already exists for this course.' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')
    fireEvent.click(screen.getByRole('button', { name: '+ New Question Bank' }))
    fireEvent.change(screen.getByPlaceholderText('Bank Name'), { target: { value: 'Midterm Bank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('A question bank with this name already exists for this course.')
  })

  it('edits a question bank', async () => {
    const updated = { bank_id: 1, bank_name: 'Renamed Bank', course_id: 1, status: 'active' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateQuestionBank.mockResolvedValue({ data: updated })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Edit this question bank' }))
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

  it('opens the share modal for the owner via the share icon', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Share this question bank' }))

    expect(await screen.findByText('Share "Midterm Bank"')).toBeInTheDocument()
    expect(fetchBankShares).toHaveBeenCalledWith(1)
  })

  it('does not show the share icon when the user cannot manage shares', async () => {
    fetchQuestionBanks.mockResolvedValue({
      data: [{ ...BANK, can_manage_shares: false }],
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    expect(screen.queryByRole('button', { name: 'Share this question bank' })).not.toBeInTheDocument()
  })

  it('shows Copy but not Share for an edit share recipient who is not the bank creator', async () => {
    fetchQuestionBanks.mockResolvedValue({
      data: [{
        ...BANK,
        created_by_user_id: 2,
        can_manage_shares: false,
        can_copy: true,
        can_edit: true,
        can_delete_bank: false,
      }],
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    expect(screen.queryByRole('button', { name: 'Share this question bank' })).not.toBeInTheDocument()
    openBankMenu()
    expect(screen.getByRole('menuitem', { name: 'Copy to Another Course' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Archive' })).not.toBeInTheDocument()
  })

  it('shows a share-count badge only when the bank has been shared', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [{ ...BANK, share_count: 2 }] })
    renderPage()

    expect(await screen.findByTitle('Shared with 2 instructors')).toHaveTextContent('2')
  })

  it('opens the share modal when a share manager clicks the share-count badge', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [{ ...BANK, share_count: 2 }] })
    fetchBankShares.mockResolvedValue({ data: [] })
    renderPage()

    fireEvent.click(await screen.findByTitle('Shared with 2 instructors'))

    expect(await screen.findByText('Share "Midterm Bank"')).toBeInTheDocument()
  })

  it('renders the share-count badge as inert text for a non-manager viewer', async () => {
    fetchQuestionBanks.mockResolvedValue({
      data: [{ ...BANK, share_count: 2, can_manage_shares: false }],
    })
    renderPage()

    const badge = await screen.findByTitle('Shared with 2 instructors')
    expect(badge.tagName).not.toBe('BUTTON')
  })

  it('hides the share-count badge when the bank has not been shared', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [{ ...BANK, share_count: 0 }] })
    renderPage()
    await screen.findByText('Midterm Bank')

    expect(screen.queryByTitle(/Shared with/)).not.toBeInTheDocument()
  })

  it('shows a backend error message when editing fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateQuestionBank.mockRejectedValue({
      response: { data: { detail: 'Update failed' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Edit this question bank' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Update failed')).toBeInTheDocument()
  })

  it('shows exact duplicate question bank message when editing fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateQuestionBank.mockRejectedValue({
      response: { data: { detail: 'A question bank with this name already exists for this course.' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Edit this question bank' }))
    const nameInput = screen.getByDisplayValue('Midterm Bank')
    fireEvent.change(nameInput, { target: { value: 'Final Bank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('A question bank with this name already exists for this course.')
  })

  it('archives an active bank', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateBankStatus.mockResolvedValue({ data: { ...BANK, status: 'archived' } })
    renderPage()
    await screen.findByText('Midterm Bank')

    openBankMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }))

    await waitFor(() => {
      expect(updateBankStatus).toHaveBeenCalledWith(1, '1', 'archived')
    })

    openBankMenu()
    expect(await screen.findByRole('menuitem', { name: 'Activate' })).toBeInTheDocument()
  })

  it('shows a backend error message when status update fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    updateBankStatus.mockRejectedValue({
      response: { data: { detail: 'Status update rejected' } },
    })
    renderPage()
    await screen.findByText('Midterm Bank')

    openBankMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }))

    expect(await screen.findByText('Status update rejected')).toBeInTheDocument()
  })

  it('deletes a bank after confirmation', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    deleteQuestionBank.mockResolvedValue({})
    renderPage()
    await screen.findByText('Midterm Bank')

    openBankMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    await screen.findByText('Delete Question Bank')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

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

    openBankMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    await screen.findByText('Delete Question Bank')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('Cannot delete bank with questions')).toBeInTheDocument()
  })

  it('shows aggregated difficulty, topics, and learning outcomes on the card', async () => {
    const bank = {
      ...BANK,
      difficulty: 'medium',
      topics: ['Loops', 'Recursion'],
      learning_outcomes: ['Analyze algorithms'],
    }
    fetchQuestionBanks.mockResolvedValue({ data: [bank] })
    renderPage()

    await screen.findByText('Midterm Bank')
    expect(screen.getByText('Difficulty:').closest('div')).toHaveTextContent('Difficulty: medium')
    expect(screen.getByText('Labels: Loops, Recursion')).toBeInTheDocument()
    expect(screen.getByText('Learning outcomes: Analyze algorithms')).toBeInTheDocument()
  })

  it('filters banks by difficulty', async () => {
    const easyBank = { bank_id: 1, bank_name: 'Easy Bank', course_id: 1, status: 'active', difficulty: 'easy' }
    const hardBank = { bank_id: 2, bank_name: 'Hard Bank', course_id: 1, status: 'active', difficulty: 'hard' }
    fetchQuestionBanks.mockResolvedValue({ data: [easyBank, hardBank] })
    renderPage()

    await screen.findByText('Easy Bank')
    expect(screen.getByText('Hard Bank')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'hard' } })

    expect(screen.queryByText('Easy Bank')).not.toBeInTheDocument()
    expect(screen.getByText('Hard Bank')).toBeInTheDocument()
  })

  it('filters banks by label', async () => {
    const loopsBank = { bank_id: 1, bank_name: 'Loops Bank', course_id: 1, status: 'active', topics: ['Loops'] }
    const arraysBank = { bank_id: 2, bank_name: 'Arrays Bank', course_id: 1, status: 'active', topics: ['Arrays'] }
    fetchQuestionBanks.mockResolvedValue({ data: [loopsBank, arraysBank] })
    renderPage()

    await screen.findByText('Loops Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Arrays' }))

    expect(screen.queryByText('Loops Bank')).not.toBeInTheDocument()
    expect(screen.getByText('Arrays Bank')).toBeInTheDocument()
  })

  it('matches any selected label by default, and all labels when "All labels" is chosen', async () => {
    const loopsBank = { bank_id: 1, bank_name: 'Loops Bank', course_id: 1, status: 'active', topics: ['Loops'] }
    const arraysBank = { bank_id: 2, bank_name: 'Arrays Bank', course_id: 1, status: 'active', topics: ['Arrays'] }
    const bothBank = { bank_id: 3, bank_name: 'Both Bank', course_id: 1, status: 'active', topics: ['Loops', 'Arrays'] }
    fetchQuestionBanks.mockResolvedValue({ data: [loopsBank, arraysBank, bothBank] })
    renderPage()

    await screen.findByText('Loops Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Loops' }))
    fireEvent.click(screen.getByRole('button', { name: 'Arrays' }))

    // Any label (default): matches all three banks.
    expect(screen.getByText('Loops Bank')).toBeInTheDocument()
    expect(screen.getByText('Arrays Bank')).toBeInTheDocument()
    expect(screen.getByText('Both Bank')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('All labels'))

    // All labels: only the bank carrying both survives.
    expect(screen.queryByText('Loops Bank')).not.toBeInTheDocument()
    expect(screen.queryByText('Arrays Bank')).not.toBeInTheDocument()
    expect(screen.getByText('Both Bank')).toBeInTheDocument()
  })

  it('filters banks by learning outcome', async () => {
    const analyzeBank = { bank_id: 1, bank_name: 'Analyze Bank', course_id: 1, status: 'active', learning_outcomes: ['Analyze algorithms'] }
    const designBank = { bank_id: 2, bank_name: 'Design Bank', course_id: 1, status: 'active', learning_outcomes: ['Design data structures'] }
    fetchQuestionBanks.mockResolvedValue({ data: [analyzeBank, designBank] })
    renderPage()

    await screen.findByText('Analyze Bank')

    fireEvent.change(screen.getByLabelText('Learning outcome'), { target: { value: 'Design data structures' } })

    expect(screen.queryByText('Analyze Bank')).not.toBeInTheDocument()
    expect(screen.getByText('Design Bank')).toBeInTheDocument()
  })
})

describe('QuestionBanks offering assignment', () => {
  const ARCHIVED_BANK = { bank_id: 2, bank_name: 'Old Bank', course_id: 1, status: 'archived' }

  it('shows an assigned badge for banks assigned to the offering in the URL', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchOfferingBanks.mockResolvedValue([BANK])
    renderPage('/courses/1/banks?offeringId=10')

    await screen.findByText('Midterm Bank')
    expect(fetchOfferingBanks).toHaveBeenCalledWith('10')
    expect(screen.getByText('Assigned to this offering')).toBeInTheDocument()
    openBankMenu()
    expect(screen.getByRole('menuitem', { name: 'Unassign from Course Offering' })).toBeInTheDocument()
  })

  it('shows a not-assigned badge and assign button for unassigned banks', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchOfferingBanks.mockResolvedValue([])
    renderPage('/courses/1/banks?offeringId=10')

    await screen.findByText('Midterm Bank')
    expect(screen.getByText('Not assigned')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Assign to this offering' })).toBeInTheDocument()
  })

  it('assigns an unassigned bank to the offering without a full reload', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchOfferingBanks.mockResolvedValue([])
    assignBankToOffering.mockResolvedValue({})
    renderPage('/courses/1/banks?offeringId=10')

    await screen.findByText('Midterm Bank')
    fireEvent.click(screen.getByRole('button', { name: 'Assign to this offering' }))

    await waitFor(() => {
      expect(assignBankToOffering).toHaveBeenCalledWith('10', 1)
    })
    expect(await screen.findByText('Assigned to this offering')).toBeInTheDocument()
  })

  it('unassigns an assigned bank from the offering without a full reload', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchOfferingBanks.mockResolvedValue([BANK])
    removeBankFromOffering.mockResolvedValue({})
    renderPage('/courses/1/banks?offeringId=10')

    await screen.findByText('Midterm Bank')
    openBankMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unassign from Course Offering' }))

    await waitFor(() => {
      expect(removeBankFromOffering).toHaveBeenCalledWith('10', 1)
    })
    expect(await screen.findByText('Not assigned')).toBeInTheDocument()
  })

  it('disables assigning an archived bank', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [ARCHIVED_BANK] })
    fetchOfferingBanks.mockResolvedValue([])
    renderPage('/courses/1/banks?offeringId=10')

    await screen.findByText('Old Bank')
    expect(screen.getByRole('button', { name: 'Assign to this offering' })).toBeDisabled()
  })

  it('shows a fallback error message when assignment fails', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchOfferingBanks.mockResolvedValue([])
    assignBankToOffering.mockRejectedValue({
      response: { data: { detail: 'Question bank is already assigned to this offering' } },
    })
    renderPage('/courses/1/banks?offeringId=10')

    await screen.findByText('Midterm Bank')
    fireEvent.click(screen.getByRole('button', { name: 'Assign to this offering' }))

    expect(
      await screen.findByText('Question bank is already assigned to this offering')
    ).toBeInTheDocument()
  })

  it('assigns the offering when creating a bank with an offeringId in the URL', async () => {
    const newBank = { bank_id: 3, bank_name: 'Final Bank', course_id: 1, status: 'active' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchOfferingBanks.mockResolvedValue([])
    createQuestionBank.mockResolvedValue({ data: newBank })
    renderPage('/courses/1/banks?offeringId=10')

    await screen.findByText('Midterm Bank')
    fireEvent.click(screen.getByRole('button', { name: '+ New Question Bank' }))
    fireEvent.change(screen.getByPlaceholderText('Bank Name'), { target: { value: 'Final Bank' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => {
      expect(createQuestionBank).toHaveBeenCalledWith({
        course_id: 1,
        bank_name: 'Final Bank',
        description: '',
        offering_id: 10,
      })
    })

    await screen.findByText('Final Bank')
    expect(screen.getAllByText('Assigned to this offering')).toHaveLength(1)
  })

  it('does not include offering_id when creating a bank without an offeringId in the URL', async () => {
    const newBank = { bank_id: 3, bank_name: 'Final Bank', course_id: 1, status: 'active' }
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    createQuestionBank.mockResolvedValue({ data: newBank })
    renderPage('/courses/1/banks')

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
  })
})

describe('QuestionBanks course-scoped import', () => {
  it('imports into the route course without showing a redundant course selector', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    renderPage('/courses/1/banks')
    await screen.findByText('Midterm Bank')

    fireEvent.click(screen.getByRole('button', { name: '+ New Question Bank' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Import from file' }))

    expect(screen.queryByLabelText('Course')).not.toBeInTheDocument()

    const file = new File(
      ['What is 2+2?\nA. 3\nB. 4\nANSWER: B'],
      'course-import.txt',
      { type: 'text/plain' }
    )
    fireEvent.change(screen.getByLabelText('Question bank import file'), {
      target: { files: [file] },
    })

    await screen.findByText(/1 question detected/)
    expect(screen.queryByLabelText('Course')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 1 Question' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Import 1 Question' }))

    await waitFor(() => {
      expect(importQuestionBank).toHaveBeenCalledWith(
        file,
        expect.objectContaining({
          courseId: 1,
          bankName: 'course-import',
          difficulties: { 1: 'medium' },
        })
      )
    })
  })
})

describe('QuestionBanks copy to another course', () => {
  it('shows the Copy action only for banks the user can copy', async () => {
    fetchQuestionBanks.mockResolvedValue({
      data: [
        BANK,
        {
          bank_id: 2,
          bank_name: 'Someone Else\'s Bank',
          course_id: 1,
          status: 'active',
          created_by_user_id: 2,
          can_edit: true,
          can_copy: false,
          can_manage_shares: false,
        },
      ],
    })

    renderPage()
    await screen.findByText('Midterm Bank')

    // Only one bank qualifies for a "More actions" trigger at all (the
    // other has neither can_copy nor can_delete_bank).
    expect(screen.getAllByRole('button', { name: 'More actions' })).toHaveLength(1)
    openBankMenu()
    expect(screen.getAllByRole('menuitem', { name: 'Copy to Another Course' })).toHaveLength(1)
  })

  it('opens the copy modal filtered to other active courses the user can access', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchCourses.mockResolvedValue({
      data: [
        { course_id: 1, course_code: 'CS101', course_name: 'Current course', created_by_user_id: 1, status: 'active' },
        { course_id: 5, course_code: 'CS202', course_name: 'Own other course', created_by_user_id: 1, status: 'active' },
        { course_id: 9, course_code: 'CS404', course_name: 'Collaborator course', created_by_user_id: 2, status: 'active' },
      ],
    })

    renderPage()
    await screen.findByText('Midterm Bank')

    openBankMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy to Another Course' }))

    expect(await screen.findByText('Copy Question Bank')).toBeInTheDocument()
    const options = screen.getAllByRole('option').map((option) => option.textContent)
    expect(options).toContain('CS202 — Own other course')
    expect(options).toContain('CS404 — Collaborator course')
    expect(options).not.toContain('CS101 — Current course')
  })

  it('submits a copy with the chosen course/offering and navigates to the new bank', async () => {
    fetchQuestionBanks.mockResolvedValue({ data: [BANK] })
    fetchCourses.mockResolvedValue({
      data: [{ course_id: 5, course_code: 'CS202', course_name: 'Own other course', created_by_user_id: 1, status: 'active' }],
    })
    fetchCourseOfferings.mockResolvedValue({
      data: [{ offering_id: 41, term: 'Fall', year: 2026, section: 'A', status: 'active' }],
    })

    renderPage()
    await screen.findByText('Midterm Bank')

    openBankMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy to Another Course' }))
    await screen.findByText('Copy Question Bank')

    fireEvent.change(screen.getByLabelText(/Target course/), { target: { value: '5' } })
    await waitFor(() => expect(fetchCourseOfferings).toHaveBeenCalledWith('5'))
    fireEvent.change(screen.getByLabelText(/Course offering/), { target: { value: '41' } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))

    await waitFor(() =>
      expect(duplicateQuestionBank).toHaveBeenCalledWith(1, {
        targetCourseId: 5,
        targetOfferingId: 41,
        newName: '',
      })
    )
    expect(await screen.findByText('Bank Detail Page')).toBeInTheDocument()
  })
})
