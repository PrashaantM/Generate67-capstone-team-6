import React from 'react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ExamListView from '../pages/ExamListView'
import * as api from '../api/client'
import * as coursesApi from '../api/courses'

const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => {
    const detail = error?.response?.data?.detail
    if (typeof detail === 'string' && detail.toLowerCase() !== 'not found') return detail
    return fallback
  }),
  updateExam: vi.fn(),
  duplicateExam: vi.fn(),
  unarchiveExam: vi.fn(),
  deleteExam: vi.fn(),
}))

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'instructor', token: 't', user: null }),
}))

const EXAM = {
  exam_id: 101,
  offering_id: 32,
  exam_title: 'Math Final',
  exam_date: '2026-12-15',
  total_marks: 100,
  status: 'draft',
  course_id: 5,
  course_name: 'Calculus',
  course_code: 'MATH 101',
  question_count: 3,
  banks: [{ bank_id: 1, bank_name: 'Midterm Bank' }],
}

const ARCHIVED_EXAM = {
  exam_id: 37,
  offering_id: 33,
  exam_title: 'Archived Exam',
  exam_date: '2026-10-15',
  total_marks: 100,
  status: 'archived',
  course_id: 6,
  course_name: 'Physics',
  course_code: 'PHYS 101',
  question_count: 0,
  banks: [],
}

function renderWithRouter (ui) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

describe('ExamListView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockNavigate.mockReset()
    api.fetchExams.mockResolvedValue({ data: [EXAM] })
    api.updateExam.mockResolvedValue({ data: { ...EXAM, status: 'archived' } })
    api.duplicateExam.mockResolvedValue({
      data: { ...EXAM, exam_id: 202, exam_title: 'Math Final (Copy)' },
    })
    api.unarchiveExam.mockResolvedValue({ data: { ...ARCHIVED_EXAM, status: 'draft' } })
    api.deleteExam.mockResolvedValue({})
    coursesApi.fetchCourses.mockResolvedValue({
      data: [{ course_id: 5, course_code: 'MATH 101', course_name: 'Calculus' }],
    })
    coursesApi.fetchCourseOfferings.mockResolvedValue({
      data: [{ offering_id: 32, term: 'Winter Term 1', year: 2026, section: '001' }],
    })
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('renders exam data successfully with the new columns', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
    expect(screen.getByText('2026-12-15')).toBeInTheDocument()
    expect(screen.getByText('100')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Number of Questions/i })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Courses & Q-Banks/i })).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getAllByText('Calculus', { exact: false }).length).toBeGreaterThan(0)
    expect(screen.getByText('Midterm Bank')).toBeInTheDocument()
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0)
    expect(screen.getByTestId('exam-table')).toBeInTheDocument()
  })

  it('shows the course code bolded outside parentheses and the course name inside', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    expect(screen.getByText('MATH 101')).toBeInTheDocument()
    expect(screen.getByText('(Calculus)')).toBeInTheDocument()
  })

  it('filters exams by course', async () => {
    const otherCourseExam = {
      ...EXAM,
      exam_id: 106,
      exam_title: 'Physics Midterm',
      course_id: 6,
      course_name: 'Physics',
      course_code: 'PHYS 101',
    }
    api.fetchExams.mockResolvedValue({ data: [EXAM, otherCourseExam] })
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    expect(screen.getByText('Physics Midterm')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by course' }), {
      target: { value: String(EXAM.course_id) },
    })

    expect(screen.getByText('Math Final')).toBeInTheDocument()
    expect(screen.queryByText('Physics Midterm')).not.toBeInTheDocument()
  })

  it('renders total marks as 0 instead of N/A', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{ ...EXAM, exam_id: 105, exam_title: 'History Quiz', total_marks: 0 }],
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('History Quiz')
    expect(screen.getByText('0')).toBeInTheDocument()
  })

  it('collapses and expands the Exams table like the roster panel', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    const toggle = screen.getByRole('button', { name: /Exams \(1\)/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('exam-table')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(screen.getByTestId('exam-table')).toBeInTheDocument()
  })

  it('renders empty state when API returns no exams', async () => {
    api.fetchExams.mockResolvedValue({ data: [] })

    renderWithRouter(<ExamListView />)

    expect(await screen.findByText(/No exams found/i)).toBeInTheDocument()
    expect(screen.queryByTestId('exam-table')).not.toBeInTheDocument()
  })

  it('defaults to a placeholder until the user picks an offering, then navigates to /exams/new with it', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    fireEvent.click(screen.getByRole('button', { name: 'Create New Exam' }))

    const offeringSelect = await screen.findByRole('combobox', { name: 'Course offering' })
    expect(offeringSelect).toHaveValue('')
    expect(
      within(offeringSelect).getByText('Select your Course * Course Offering * Year * Section')
    ).toBeInTheDocument()
    expect(within(offeringSelect).getByText(/MATH 101/)).toBeInTheDocument()

    const createButton = screen.getByRole('button', { name: 'Create Draft' })
    expect(createButton).toBeDisabled()

    fireEvent.change(offeringSelect, { target: { value: '32' } })
    expect(createButton).toBeEnabled()

    fireEvent.click(createButton)

    expect(mockNavigate).toHaveBeenCalledWith('/exams/new', {
      state: {
        offeringId: 32,
        offeringLabel: 'MATH 101 · Winter Term 1 · 2026 · Section 001',
      },
    })
  })

  it('does not offer a question count on the Create New Exam popup', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    fireEvent.click(screen.getByRole('button', { name: 'Create New Exam' }))

    expect(await screen.findByText('Create a New Exam')).toBeInTheDocument()
    expect(screen.queryByLabelText(/exam title/i)).not.toBeInTheDocument()
  })

  it('clicking anywhere on the row (not actions or status) navigates to Exam Details', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    fireEvent.click(screen.getByText('2026-12-15'))

    expect(mockNavigate).toHaveBeenCalledWith('/exams/101')
  })

  it('clicking the status cell does not navigate to Exam Details', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    fireEvent.click(screen.getAllByText('Draft')[0])

    expect(mockNavigate).not.toHaveBeenCalledWith('/exams/101')
  })

  it('clicking the actions cell does not navigate to Exam Details', async () => {
    renderWithRouter(<ExamListView />)

    await screen.findByText('Math Final')
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

    expect(mockNavigate).not.toHaveBeenCalledWith('/exams/101')
  })

  it('shows Duplicate, Finalize, and Archive actions for a draft exam', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalize' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload Results' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'View Analytics' })).not.toBeInTheDocument()
  })

  it('shows Export Exam, Exam Complete, Duplicate, and Archive actions for a finalized exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'finalized' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.getByRole('link', { name: 'Export Exam' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exam Complete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Finalize' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload Results' })).not.toBeInTheDocument()
  })

  it('marks a finalized exam complete', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'finalized' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Exam Complete' }))

    await waitFor(() => {
      expect(api.updateExam).toHaveBeenCalledWith(101, { status: 'completed' })
    })
  })

  it('guides instructors to generate a variant before completing a zero-variant exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'finalized', variant_count: 0 }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Exam Complete' }))

    expect(await screen.findByText(/at least one exam variant must be generated/i)).toBeInTheDocument()
    expect(api.updateExam).not.toHaveBeenCalled()
  })

  it('surfaces a stale completion request failure from the backend', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'finalized', variant_count: 1 }] })
    api.updateExam.mockRejectedValue({ response: { status: 409, data: { detail: 'Generate a variant before completing this exam.' } } })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Exam Complete' }))
    await waitFor(() => expect(screen.getByText(/generate a variant before completing/i)).toBeInTheDocument())
  })

  it('opens the Exports page for the exam when Export Exam is clicked on a finalized exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'finalized' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    // Export Exam is a real Link now (see IconButton's `to` prop), not a
    // button wired to navigate() -- assert on its href instead.
    expect(screen.getByRole('link', { name: 'Export Exam' })).toHaveAttribute(
      'href',
      '/exports?examId=101'
    )
  })

  it('shows Export Exam, Duplicate, Upload Results, and Archive actions for a completed exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'completed' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.getByRole('link', { name: 'Export Exam' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload Results' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()
  })

  it('opens the Exports page for the exam when Export Exam is clicked on a completed exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'completed' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.getByRole('link', { name: 'Export Exam' })).toHaveAttribute(
      'href',
      '/exports?examId=101'
    )
  })

  it('shows Export Exam, Duplicate, View Analysis, Remove Results, and Archive actions once analytics are available', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{ ...EXAM, status: 'analytics_available' }],
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(
      screen.getByRole('link', { name: 'Export Exam' })
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', { name: 'Duplicate' })
    ).toBeInTheDocument()

    expect(
      screen.getByRole('link', { name: 'View Analysis' })
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', { name: 'Remove Results' })
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', { name: 'Archive' })
    ).toBeInTheDocument()

    expect(
      screen.getAllByText('Analytics Available').length
    ).toBeGreaterThan(0)
  })

  it('hides archived exams unless the Archived filter is selected', async () => {
    api.fetchExams.mockResolvedValue({ data: [EXAM, ARCHIVED_EXAM] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.queryByText('Archived Exam')).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by status' }), {
      target: { value: 'archived' },
    })

    expect(await screen.findByText('Archived Exam')).toBeInTheDocument()
    expect(screen.queryByText('Math Final')).not.toBeInTheDocument()
  })

  it('shows Unarchive (not Duplicate or Archive) for already archived exams', async () => {
    api.fetchExams.mockResolvedValue({ data: [ARCHIVED_EXAM] })
    renderWithRouter(<ExamListView />)

    fireEvent.change(await screen.findByRole('combobox', { name: 'Filter by status' }), {
      target: { value: 'archived' },
    })
    await screen.findByText('Archived Exam')

    expect(screen.getByRole('button', { name: 'Unarchive' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Duplicate' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
  })

  it('unarchives an exam and refreshes the list', async () => {
    api.fetchExams.mockResolvedValue({ data: [ARCHIVED_EXAM] })
    renderWithRouter(<ExamListView />)

    fireEvent.change(await screen.findByRole('combobox', { name: 'Filter by status' }), {
      target: { value: 'archived' },
    })
    await screen.findByText('Archived Exam')

    fireEvent.click(screen.getByRole('button', { name: 'Unarchive' }))

    await waitFor(() => {
      expect(api.unarchiveExam).toHaveBeenCalledWith(37)
    })
    expect(api.fetchExams).toHaveBeenCalledTimes(2)
  })

  it('duplicates an exam and navigates to its Exam Details page', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

    await waitFor(() => {
      expect(api.duplicateExam).toHaveBeenCalledWith(101, { keep_variants: false })
    })
    expect(mockNavigate).toHaveBeenCalledWith('/exams/202', { state: { freshlyCreated: true } })
  })

  it('shows a Keep/Discard Variants dialog when duplicating a completed exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'completed' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

    expect(await screen.findByRole('heading', { name: 'Duplicate Exam' })).toBeInTheDocument()
    expect(api.duplicateExam).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Keep Variants' }))

    await waitFor(() => {
      expect(api.duplicateExam).toHaveBeenCalledWith(101, { keep_variants: true })
    })
  })

  it('discards variants when chosen from the duplicate dialog', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'completed' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Discard Variants' }))

    await waitFor(() => {
      expect(api.duplicateExam).toHaveBeenCalledWith(101, { keep_variants: false })
    })
  })

  it('warns that analytics will not carry over when duplicating an analytics_available exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'analytics_available' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

    expect(await screen.findByText(/Analytics and imported results will not carry over/)).toBeInTheDocument()
  })

  it('cancelling the duplicate dialog does not call duplicateExam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'completed' }] })
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    await screen.findByRole('heading', { name: 'Duplicate Exam' })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('heading', { name: 'Duplicate Exam' })).not.toBeInTheDocument()
    expect(api.duplicateExam).not.toHaveBeenCalled()
  })

  it('shows actionable feedback when duplication fails', async () => {
    api.duplicateExam.mockRejectedValue({
      response: { status: 404, data: { detail: 'Not Found' } },
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to duplicate this exam. It may have been deleted or you may no longer have access.'
    )
  })

  it('finalizes a draft exam', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Finalize' }))

    await waitFor(() => {
      expect(api.updateExam).toHaveBeenCalledWith(101, { status: 'finalized' })
    })
  })

  it('archives an exam and refreshes the list', async () => {
    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))

    await waitFor(() => {
      expect(api.updateExam).toHaveBeenCalledWith(101, { status: 'archived' })
    })
    expect(window.confirm).toHaveBeenCalledOnce()
    expect(api.fetchExams).toHaveBeenCalledTimes(2)
  })

  it('does not archive when confirmation is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }))

    expect(api.updateExam).not.toHaveBeenCalled()
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
  })

  it('opens results upload from a completed exam', async () => {
    api.fetchExams.mockResolvedValue({ data: [{ ...EXAM, status: 'completed' }] })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    fireEvent.click(screen.getByRole('button', { name: 'Upload Results' }))

    expect(mockNavigate).toHaveBeenCalledWith(
      '/exams/101/results/upload',
      { state: { examTitle: 'Math Final', uploadOrigin: 'exam-list' } }
    )
  })

  it('links to analytics once results are available', async () => {
    api.fetchExams.mockResolvedValue({
      data: [{ ...EXAM, status: 'analytics_available' }],
    })

    renderWithRouter(<ExamListView />)
    await screen.findByText('Math Final')

    expect(screen.getByRole('link', { name: 'View Analysis' })).toHaveAttribute(
      'href',
      '/exams/101/analysis'
    )
  })

  it('displays an error message if the API call fails', async () => {
    api.fetchExams.mockRejectedValue(new Error('Network Error'))

    renderWithRouter(<ExamListView />)

    const errorMsg = await screen.findByText('Unable to load exams. Refresh the page and try again.')
    expect(errorMsg).toBeInTheDocument()
  })

  describe('bulk selection and context menu', () => {
    const EXAM_A = { ...EXAM, exam_id: 101, exam_title: 'Alpha Exam' }
    const EXAM_B = { ...EXAM, exam_id: 102, exam_title: 'Bravo Exam' }
    const EXAM_C = { ...EXAM, exam_id: 103, exam_title: 'Charlie Exam' }

    beforeEach(() => {
      api.fetchExams.mockResolvedValue({ data: [EXAM_A, EXAM_B, EXAM_C] })
    })

    function rowFor (title) {
      return screen.getByText(title).closest('tr')
    }

    it('Ctrl-click selects multiple rows without navigating', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      fireEvent.click(rowFor('Bravo Exam'), { ctrlKey: true })

      expect(screen.getByText('2 selected')).toBeInTheDocument()
      expect(mockNavigate).not.toHaveBeenCalled()
    })

    it('click-and-drag selects a contiguous range of rows without navigating', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.mouseDown(rowFor('Alpha Exam'))
      fireEvent.mouseEnter(rowFor('Bravo Exam'))
      fireEvent.mouseEnter(rowFor('Charlie Exam'))
      fireEvent.mouseUp(rowFor('Charlie Exam'))
      fireEvent.click(rowFor('Charlie Exam'))

      expect(screen.getByText('3 selected')).toBeInTheDocument()
      expect(mockNavigate).not.toHaveBeenCalled()
    })

    it('Shift-click selects a range from the existing anchor, not the clicked row', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      // Establish the anchor on Alpha via Ctrl-click.
      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      expect(screen.getByText('1 selected')).toBeInTheDocument()

      // Shift-click's mousedown fires before its click handler -- it must
      // not clobber the anchor Ctrl-click just planted on Alpha.
      fireEvent.mouseDown(rowFor('Charlie Exam'), { shiftKey: true })
      fireEvent.click(rowFor('Charlie Exam'), { shiftKey: true })

      expect(screen.getByText('3 selected')).toBeInTheDocument()
    })

    it('a cold-start Shift-click with no prior anchor selects just that row', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.mouseDown(rowFor('Bravo Exam'), { shiftKey: true })
      fireEvent.click(rowFor('Bravo Exam'), { shiftKey: true })

      expect(screen.getByText('1 selected')).toBeInTheDocument()
    })

    it('Shift-click after a drag-select ranges from the drag anchor', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.mouseDown(rowFor('Alpha Exam'))
      fireEvent.mouseEnter(rowFor('Bravo Exam'))
      fireEvent.mouseUp(rowFor('Bravo Exam'))
      fireEvent.click(rowFor('Bravo Exam'))
      expect(screen.getByText('2 selected')).toBeInTheDocument()

      fireEvent.mouseDown(rowFor('Charlie Exam'), { shiftKey: true })
      fireEvent.click(rowFor('Charlie Exam'), { shiftKey: true })

      expect(screen.getByText('3 selected')).toBeInTheDocument()
    })

    it('clicking an isolated status cell does not create a Shift-click anchor', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      const statusCell = within(rowFor('Alpha Exam')).getByText('Draft').closest('td')
      fireEvent.mouseDown(statusCell)
      fireEvent.click(statusCell)

      fireEvent.mouseDown(rowFor('Charlie Exam'), { shiftKey: true })
      fireEvent.click(rowFor('Charlie Exam'), { shiftKey: true })

      expect(screen.getByText('1 selected')).toBeInTheDocument()
      expect(rowFor('Charlie Exam').className).toMatch(/selectedRow/)
      expect(rowFor('Alpha Exam').className).not.toMatch(/selectedRow/)
    })

    it('a plain click while a selection is active clears it instead of navigating', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      expect(screen.getByText('1 selected')).toBeInTheDocument()

      fireEvent.click(rowFor('Bravo Exam'))

      expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
      expect(mockNavigate).not.toHaveBeenCalled()
    })

    it('a plain click with no active selection still navigates as before', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'))

      expect(mockNavigate).toHaveBeenCalledWith('/exams/101')
    })

    it('Escape clears the selection', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      expect(screen.getByText('1 selected')).toBeInTheDocument()

      fireEvent.keyDown(document, { key: 'Escape' })

      expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
    })

    it('bulk-archives the selected exams from the selection toolbar', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      fireEvent.click(rowFor('Bravo Exam'), { ctrlKey: true })

      const toolbar = screen.getByRole('toolbar', { name: 'Bulk exam actions' })
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Archive' }))

      await waitFor(() => {
        expect(api.updateExam).toHaveBeenCalledWith(101, { status: 'archived' })
        expect(api.updateExam).toHaveBeenCalledWith(102, { status: 'archived' })
      })
      expect(await screen.findByText('Archived 2 exam(s).')).toBeInTheDocument()
      expect(api.fetchExams).toHaveBeenCalledTimes(2)
      expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
    })

    it('right-clicking an unselected row selects only it and opens a context menu', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.contextMenu(rowFor('Alpha Exam'))

      const menu = await screen.findByRole('menu')
      expect(within(menu).getByText('1 selected')).toBeInTheDocument()
      expect(within(menu).getByRole('menuitem', { name: 'Archive 1' })).toBeInTheDocument()
      expect(within(menu).getByRole('menuitem', { name: 'Delete 1 Permanently' })).toBeInTheDocument()
      expect(within(menu).queryByRole('menuitem', { name: /Unarchive/ })).not.toBeInTheDocument()
    })

    it('right-clicking an already-selected row keeps the full multi-selection', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      fireEvent.click(rowFor('Bravo Exam'), { ctrlKey: true })
      fireEvent.contextMenu(rowFor('Bravo Exam'))

      const menu = await screen.findByRole('menu')
      expect(within(menu).getByText('2 selected')).toBeInTheDocument()
    })

    it('performs a bulk action from the context menu and closes it', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.contextMenu(rowFor('Alpha Exam'))
      const menu = await screen.findByRole('menu')
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Archive 1' }))

      await waitFor(() => {
        expect(api.updateExam).toHaveBeenCalledWith(101, { status: 'archived' })
      })
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })

    it('bulk-unarchives and bulk-deletes selected archived exams', async () => {
      const ARCHIVED_A = { ...ARCHIVED_EXAM, exam_id: 201, exam_title: 'Archived A' }
      const ARCHIVED_B = { ...ARCHIVED_EXAM, exam_id: 202, exam_title: 'Archived B' }
      api.fetchExams.mockResolvedValue({ data: [ARCHIVED_A, ARCHIVED_B] })

      renderWithRouter(<ExamListView />)
      fireEvent.change(await screen.findByRole('combobox', { name: 'Filter by status' }), {
        target: { value: 'archived' },
      })
      await screen.findByText('Archived A')

      fireEvent.click(rowFor('Archived A'), { ctrlKey: true })
      fireEvent.click(rowFor('Archived B'), { ctrlKey: true })

      const toolbar = screen.getByRole('toolbar', { name: 'Bulk exam actions' })
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Delete Permanently' }))

      await waitFor(() => {
        expect(api.deleteExam).toHaveBeenCalledWith(201)
        expect(api.deleteExam).toHaveBeenCalledWith(202)
      })
    })

    it('excludes archived exams whose course is archived from bulk-unarchive', async () => {
      const blockedArchived = {
        ...ARCHIVED_EXAM,
        exam_id: 301,
        exam_title: 'Blocked Archived',
        course_status: 'archived',
      }
      api.fetchExams.mockResolvedValue({ data: [blockedArchived] })

      renderWithRouter(<ExamListView />)
      fireEvent.change(await screen.findByRole('combobox', { name: 'Filter by status' }), {
        target: { value: 'archived' },
      })
      await screen.findByText('Blocked Archived')

      fireEvent.click(rowFor('Blocked Archived'), { ctrlKey: true })

      const toolbar = screen.getByRole('toolbar', { name: 'Bulk exam actions' })
      expect(within(toolbar).queryByRole('button', { name: 'Unarchive' })).not.toBeInTheDocument()
      expect(within(toolbar).getByRole('button', { name: 'Delete Permanently' })).toBeInTheDocument()
    })

    it('excludes archived exams whose offering is archived from bulk-unarchive', async () => {
      const blockedArchived = {
        ...ARCHIVED_EXAM,
        exam_id: 302,
        exam_title: 'Offering Blocked',
        offering_status: 'archived',
      }
      api.fetchExams.mockResolvedValue({ data: [blockedArchived] })

      renderWithRouter(<ExamListView />)
      fireEvent.change(await screen.findByRole('combobox', { name: 'Filter by status' }), {
        target: { value: 'archived' },
      })
      await screen.findByText('Offering Blocked')

      fireEvent.click(rowFor('Offering Blocked'), { ctrlKey: true })

      const toolbar = screen.getByRole('toolbar', { name: 'Bulk exam actions' })
      expect(within(toolbar).queryByRole('button', { name: 'Unarchive' })).not.toBeInTheDocument()
      expect(within(toolbar).getByRole('button', { name: 'Delete Permanently' })).toBeInTheDocument()
    })

    it('disables bulk-action controls and suppresses the context menu while a bulk action is pending', async () => {
      let resolveUpdate
      api.updateExam.mockImplementation(() => new Promise(resolve => { resolveUpdate = resolve }))

      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      const toolbar = screen.getByRole('toolbar', { name: 'Bulk exam actions' })
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Archive' }))

      expect(within(toolbar).getByRole('button', { name: 'Archive' })).toBeDisabled()
      expect(within(toolbar).getByRole('button', { name: 'Clear Selection' })).toBeDisabled()

      // Right-clicking while the action is in flight must not open a new
      // context menu that could kick off an overlapping bulk action.
      fireEvent.contextMenu(rowFor('Alpha Exam'))
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()

      resolveUpdate({ data: { ...EXAM_A, status: 'archived' } })
      await waitFor(() => expect(api.updateExam).toHaveBeenCalledTimes(1))
    })

    it('keeps bulk-action controls disabled until the exam list refresh completes', async () => {
      let resolveReload
      api.fetchExams
        .mockResolvedValueOnce({ data: [EXAM_A, EXAM_B, EXAM_C] })
        .mockImplementationOnce(() => new Promise(resolve => { resolveReload = resolve }))

      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      const toolbar = screen.getByRole('toolbar', { name: 'Bulk exam actions' })
      const archiveButton = within(toolbar).getByRole('button', { name: 'Archive' })
      fireEvent.click(archiveButton)

      await waitFor(() => expect(api.fetchExams).toHaveBeenCalledTimes(2))
      expect(archiveButton).toBeDisabled()

      fireEvent.click(archiveButton)
      expect(api.updateExam).toHaveBeenCalledTimes(1)

      resolveReload({ data: [{ ...EXAM_A, status: 'archived' }, EXAM_B, EXAM_C] })
      await waitFor(() => {
        expect(screen.queryByRole('toolbar', { name: 'Bulk exam actions' })).not.toBeInTheDocument()
      })
    })

    it('changing the status filter clears the selection', async () => {
      renderWithRouter(<ExamListView />)
      await screen.findByText('Alpha Exam')

      fireEvent.click(rowFor('Alpha Exam'), { ctrlKey: true })
      expect(screen.getByText('1 selected')).toBeInTheDocument()

      fireEvent.change(screen.getByRole('combobox', { name: 'Filter by status' }), {
        target: { value: 'draft' },
      })

      expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
    })
  })
})
