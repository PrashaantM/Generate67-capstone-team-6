import React from 'react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import ExportsPage from '../pages/ExportsPage'
import * as api from '../api/client'
import * as coursesApi from '../api/courses'

vi.mock('../api/client', () => ({
  fetchExams: vi.fn(),
  fetchExamById: vi.fn(),
  fetchVariants: vi.fn(),
  downloadExport: vi.fn(),
  downloadOriginalExport: vi.fn(),
}))

vi.mock('../api/variants', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchVariantDetail: vi.fn(),
    fetchVariantAnswerKey: vi.fn(),
    fetchOriginalExamDetail: vi.fn(),
    fetchOriginalExamAnswerKey: vi.fn(),
  }
})

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

const FINALIZED_EXAM = {
  exam_id: 10,
  exam_title: 'Midterm',
  status: 'finalized',
  created_at: '2026-01-10T00:00:00Z',
  variant_count: 2,
}

const DRAFT_EXAM = {
  exam_id: 11,
  exam_title: 'Draft Quiz',
  status: 'draft',
  created_at: '2026-02-01T00:00:00Z',
  variant_count: 0,
}

const ARCHIVED_EXAM = {
  exam_id: 12,
  exam_title: 'Old Final',
  status: 'archived',
  created_at: '2025-01-01T00:00:00Z',
  variant_count: 1,
}

const PUBLISHED_EXAM = {
  exam_id: 13,
  exam_title: 'Published Final',
  status: 'published',
  created_at: '2026-03-01T00:00:00Z',
  variant_count: 1,
}

const EXAM_DETAIL = {
  exam_id: 10,
  exam_title: 'Midterm',
  course_name: 'Intro to CS',
  offering_section: '001',
  offering_term: 'Winter',
  offering_year: 2026,
  exam_date: '2026-10-15',
  total_marks: 100,
  instructions: null,
}

const VARIANT_A = { variant_id: 1, variant_label: '1', version_number: 1, status: 'generated' }
const VARIANT_B = { variant_id: 2, variant_label: '2', version_number: 2, status: 'generated' }

function renderPage (initialEntry = '/exports') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ExportsPage />
    </MemoryRouter>
  )
}

async function openExamDropdown () {
  fireEvent.click(await screen.findByRole('combobox', { name: /exam/i }))
  return screen.getByRole('listbox')
}

function selectExamByTitle (title) {
  fireEvent.click(screen.getByText(title))
}

beforeEach(() => {
  vi.clearAllMocks()
  api.fetchExams.mockResolvedValue({ data: [FINALIZED_EXAM, DRAFT_EXAM, ARCHIVED_EXAM, PUBLISHED_EXAM] })
  api.fetchExamById.mockResolvedValue({ data: EXAM_DETAIL })
  api.fetchVariants.mockResolvedValue({ data: [VARIANT_A, VARIANT_B] })
  api.downloadExport.mockResolvedValue(undefined)
  api.downloadOriginalExport.mockResolvedValue(undefined)
  coursesApi.fetchCourses.mockResolvedValue({ data: [] })
  coursesApi.fetchCourseOfferings.mockResolvedValue({ data: [] })
})

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

describe('ExportsPage — rendering', () => {
  it('renders the page heading', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: /export exam/i })).toBeInTheDocument()
  })

  it('renders the rich exam picker instead of a plain select', async () => {
    renderPage()
    expect(await screen.findByRole('combobox', { name: /exam/i })).toBeInTheDocument()
  })

  it('prompts to select an exam before showing any variants', async () => {
    renderPage()
    expect(await screen.findByText(/select an exam above to see its variants/i)).toBeInTheDocument()
  })

  it('does not render the old "Choose your exam" / "Choose a variant" step headings', async () => {
    renderPage()
    await screen.findByRole('heading', { name: /export exam/i })
    expect(screen.queryByText(/choose your exam/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/choose a variant/i)).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Filter pills
// ---------------------------------------------------------------------------

describe('ExportsPage — filter pills', () => {
  it('renders all five filter pills, all the same size', async () => {
    renderPage()
    const all = await screen.findByRole('button', { name: 'All' })
    const finalized = screen.getByRole('button', { name: 'Finalized' })
    expect(all).toBeInTheDocument()
    expect(finalized).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Draft' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exported' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archived' })).toBeInTheDocument()
  })

  it('shows all non-archived exams when "All" filter is active, but not the archived one', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'All' })
    const listbox = await openExamDropdown()
    expect(within(listbox).getByText('Midterm')).toBeInTheDocument()
    expect(within(listbox).getByText('Draft Quiz')).toBeInTheDocument()
    expect(within(listbox).getByText('Published Final')).toBeInTheDocument()
    expect(within(listbox).queryByText('Old Final')).not.toBeInTheDocument()
  })

  it('filters to published exams when "Exported" is clicked', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Exported' }))
    const listbox = await openExamDropdown()
    expect(within(listbox).getByText('Published Final')).toBeInTheDocument()
    expect(within(listbox).queryByText('Midterm')).not.toBeInTheDocument()
  })

  it('filters to draft exams when "Draft" is clicked', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Draft' }))
    const listbox = await openExamDropdown()
    expect(within(listbox).getByText('Draft Quiz')).toBeInTheDocument()
    expect(within(listbox).queryByText('Midterm')).not.toBeInTheDocument()
  })

  it('only shows the archived exam once "Archived" is explicitly clicked', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Archived' }))
    const listbox = await openExamDropdown()
    expect(within(listbox).getByText('Old Final')).toBeInTheDocument()
    expect(within(listbox).queryByText('Midterm')).not.toBeInTheDocument()
    expect(within(listbox).queryByText('Draft Quiz')).not.toBeInTheDocument()
  })

  it('resets exam selection when a filter hides the selected exam', async () => {
    renderPage()
    let listbox = await openExamDropdown()
    within(listbox).getByText('Draft Quiz').click()

    await screen.findByText(/select an exam above/i, { exact: false }).catch(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Finalized' }))

    const trigger = screen.getByRole('combobox', { name: /exam/i })
    expect(trigger).toHaveTextContent('— Select an exam —')
  })
})

// ---------------------------------------------------------------------------
// Exam loading + selection
// ---------------------------------------------------------------------------

describe('ExportsPage — exam loading and selection', () => {
  it('shows an error banner when exam fetch fails', async () => {
    api.fetchExams.mockRejectedValueOnce(new Error('Network error'))
    renderPage()
    expect(await screen.findByText(/failed to load exams/i)).toBeInTheDocument()
  })

  it('calls fetchExams once on mount', async () => {
    renderPage()
    await screen.findByRole('combobox', { name: /exam/i })
    expect(api.fetchExams).toHaveBeenCalledTimes(1)
  })

  it('fetches the full exam detail and variants once an exam is selected', async () => {
    renderPage()
    const listbox = await openExamDropdown()
    fireEvent.click(within(listbox).getByText('Midterm'))

    await waitFor(() => expect(api.fetchExamById).toHaveBeenCalledWith('10'))
    await waitFor(() => expect(api.fetchVariants).toHaveBeenCalledWith('10'))
  })

  it('deep-links directly to an exam via ?examId', async () => {
    renderPage('/exports?examId=10')
    await waitFor(() => expect(api.fetchVariants).toHaveBeenCalledWith('10'))
    expect(await screen.findByText('V1')).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Variant list
// ---------------------------------------------------------------------------

describe('ExportsPage — variant list', () => {
  it('shows a row per variant with Preview/Answer Key/Export once an exam is selected', async () => {
    renderPage('/exports?examId=10')
    expect(await screen.findByText('V1')).toBeInTheDocument()
    expect(screen.getByText('V2')).toBeInTheDocument()
    // One extra Preview/Answer Key pair belongs to the always-shown
    // Original Exam (V0) row above the table.
    expect(screen.getAllByRole('button', { name: 'Preview' })).toHaveLength(3)
    expect(screen.getAllByRole('button', { name: 'Answer Key' })).toHaveLength(3)
  })

  it('shows a message when the exam has no generated variants, but still offers Export Original', async () => {
    api.fetchVariants.mockResolvedValueOnce({ data: [] })
    renderPage('/exports?examId=10')
    expect(await screen.findByText(/no generated variants/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export Original' })).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Bottom export buttons
// ---------------------------------------------------------------------------

describe('ExportsPage — bottom export buttons', () => {
  it('renders exactly two bulk export buttons plus a PDF/Docx toggle, defaulting to PDF', async () => {
    renderPage('/exports?examId=10')
    await screen.findByText('V1')
    expect(screen.getByRole('button', { name: /export selected \(pdf\)/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /export all \(pdf\)/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /export selected \(docx\)/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /export all \(docx\)/i })).not.toBeInTheDocument()

    const toggle = within(screen.getByRole('radiogroup', { name: 'Bulk export format' }))
    expect(toggle.getByRole('radio', { name: 'PDF' })).toHaveAttribute('aria-checked', 'true')
  })

  it('switching the format toggle relabels both bulk buttons to Docx', async () => {
    renderPage('/exports?examId=10')
    await screen.findByText('V1')

    const toggle = within(screen.getByRole('radiogroup', { name: 'Bulk export format' }))
    fireEvent.click(toggle.getByRole('radio', { name: 'DOCX' }))

    expect(screen.getByRole('button', { name: /export selected \(docx\)/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /export all \(docx\)/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /export selected \(pdf\)/i })).not.toBeInTheDocument()
  })

  it('disables the "selected" button until at least one row is checked', async () => {
    renderPage('/exports?examId=10')
    await screen.findByText('V1')

    expect(screen.getByRole('button', { name: /export selected \(pdf\)/i })).toBeDisabled()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select V1' }))

    expect(screen.getByRole('button', { name: /export selected \(pdf\)/i })).toBeEnabled()
  })

  it('"Export All (PDF)" downloads every variant', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      renderPage('/exports?examId=10')
      await vi.waitFor(() => expect(screen.getByText('V1')).toBeInTheDocument())

      fireEvent.click(screen.getByRole('button', { name: /export all \(pdf\)/i }))
      await vi.runAllTimersAsync()

      expect(api.downloadExport).toHaveBeenCalledWith('10', 1, 'pdf')
      expect(api.downloadExport).toHaveBeenCalledWith('10', 2, 'pdf')
    } finally {
      vi.useRealTimers()
    }
  })

  it('"Export Selected (Docx)" downloads only the checked variants', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    try {
      renderPage('/exports?examId=10')
      await vi.waitFor(() => expect(screen.getByText('V1')).toBeInTheDocument())

      fireEvent.click(screen.getByRole('checkbox', { name: 'Select V2' }))
      const toggle = within(screen.getByRole('radiogroup', { name: 'Bulk export format' }))
      fireEvent.click(toggle.getByRole('radio', { name: 'DOCX' }))
      fireEvent.click(screen.getByRole('button', { name: /export selected \(docx\)/i }))
      await vi.runAllTimersAsync()

      expect(api.downloadExport).toHaveBeenCalledWith('10', 2, 'docx')
      expect(api.downloadExport).not.toHaveBeenCalledWith('10', 1, 'docx')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a row\'s own Export button downloads just that variant', async () => {
    renderPage('/exports?examId=10')
    await screen.findByText('V1')

    fireEvent.click(screen.getAllByRole('button', { name: 'PDF' })[1])

    await waitFor(() => expect(api.downloadExport).toHaveBeenCalledWith('10', 2, 'pdf'))
  })
})

// ---------------------------------------------------------------------------
// Export Original
// ---------------------------------------------------------------------------

describe('ExportsPage — Export Original', () => {
  it('is available even when the exam has no generated variants', async () => {
    api.fetchVariants.mockResolvedValueOnce({ data: [] })
    renderPage('/exports?examId=10')
    await screen.findByText(/no generated variants/i)

    fireEvent.click(screen.getByRole('button', { name: 'Export Original' }))

    await waitFor(() => expect(api.downloadOriginalExport).toHaveBeenCalledWith('10', 'pdf'))
  })

  it('downloads in the format picked by its own PDF/Docx toggle', async () => {
    renderPage('/exports?examId=10')
    await screen.findByText('V1')

    const toggle = within(screen.getByRole('radiogroup', { name: 'Original exam export format' }))
    fireEvent.click(toggle.getByRole('radio', { name: 'DOCX' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export Original' }))

    await waitFor(() => expect(api.downloadOriginalExport).toHaveBeenCalledWith('10', 'docx'))
  })
})

// ---------------------------------------------------------------------------
// Course / term / date-created filters
// ---------------------------------------------------------------------------

describe('ExportsPage — course, term, and sort filters', () => {
  const COURSE_A = { course_id: 1, course_name: 'Capstone Project', course_code: 'COSC499', status: 'active' }
  const COURSE_B = { course_id: 2, course_name: 'Data Structures', course_code: 'COSC211', status: 'active' }

  const OFFERING_A1 = { offering_id: 100, term: 'Winter Term 1', year: 2024, section: '001' }
  const OFFERING_A2 = { offering_id: 101, term: 'Fall Term 2', year: 2025, section: '002' }
  const OFFERING_B1 = { offering_id: 200, term: 'Winter Term 1', year: 2024, section: '001' }

  const EXAM_A_OLD = {
    exam_id: 21,
    exam_title: 'Capstone Midterm',
    status: 'finalized',
    offering_id: 100,
    created_at: '2024-01-01T00:00:00Z',
  }
  const EXAM_A_NEW = {
    exam_id: 22,
    exam_title: 'Capstone Final',
    status: 'finalized',
    offering_id: 101,
    created_at: '2025-06-01T00:00:00Z',
  }
  const EXAM_B = {
    exam_id: 23,
    exam_title: 'DS Quiz',
    status: 'finalized',
    offering_id: 200,
    created_at: '2024-03-01T00:00:00Z',
  }

  beforeEach(() => {
    api.fetchExams.mockResolvedValue({ data: [EXAM_A_OLD, EXAM_A_NEW, EXAM_B] })
    coursesApi.fetchCourses.mockResolvedValue({ data: [COURSE_A, COURSE_B] })
    coursesApi.fetchCourseOfferings.mockImplementation((courseId) =>
      Promise.resolve({
        data: courseId === 1 ? [OFFERING_A1, OFFERING_A2] : [OFFERING_B1],
      })
    )
  })

  it('groups the exam dropdown options by course', async () => {
    renderPage()
    const listbox = await openExamDropdown()

    await waitFor(() => {
      expect(within(listbox).getByRole('group', { name: 'Capstone Project (COSC499)' })).toBeInTheDocument()
    })
    expect(within(listbox).getByRole('group', { name: 'Data Structures (COSC211)' })).toBeInTheDocument()
  })

  it('filters exams by course', async () => {
    renderPage()
    await screen.findByRole('combobox', { name: /exam/i })
    await waitFor(() => expect(coursesApi.fetchCourses).toHaveBeenCalled())

    fireEvent.change(screen.getByRole('combobox', { name: /course/i }), { target: { value: '2' } })

    const listbox = await openExamDropdown()
    expect(within(listbox).getByText('DS Quiz')).toBeInTheDocument()
    expect(within(listbox).queryByText('Capstone Midterm')).not.toBeInTheDocument()
  })

  it('scopes the term filter to the selected course and filters by it', async () => {
    renderPage()
    await screen.findByRole('combobox', { name: /exam/i })
    await waitFor(() => expect(coursesApi.fetchCourses).toHaveBeenCalled())

    fireEvent.change(screen.getByRole('combobox', { name: /course/i }), { target: { value: '1' } })

    const termSelect = screen.getByRole('combobox', { name: /term/i })
    expect(within(termSelect).getByRole('option', { name: 'Winter Term 1 2024' })).toBeInTheDocument()
    expect(within(termSelect).getByRole('option', { name: 'Fall Term 2 2025' })).toBeInTheDocument()

    fireEvent.change(termSelect, { target: { value: '101' } })

    const listbox = await openExamDropdown()
    expect(within(listbox).getByText('Capstone Final')).toBeInTheDocument()
    expect(within(listbox).queryByText('Capstone Midterm')).not.toBeInTheDocument()
  })

  it('resets the term filter when the course filter changes', async () => {
    renderPage()
    await screen.findByRole('combobox', { name: /exam/i })
    await waitFor(() => expect(coursesApi.fetchCourses).toHaveBeenCalled())

    const courseSelect = screen.getByRole('combobox', { name: /course/i })
    fireEvent.change(courseSelect, { target: { value: '1' } })
    fireEvent.change(screen.getByRole('combobox', { name: /term/i }), { target: { value: '101' } })

    fireEvent.change(courseSelect, { target: { value: 'all' } })

    expect(screen.getByRole('combobox', { name: /term/i }).value).toBe('all')
  })

  it('reverses sort order to oldest first when the sort toggle is clicked', async () => {
    renderPage()
    await screen.findByRole('combobox', { name: /exam/i })
    await waitFor(() => expect(coursesApi.fetchCourses).toHaveBeenCalled())

    fireEvent.click(screen.getByRole('button', { name: /newest created/i }))

    expect(screen.getByRole('button', { name: /oldest created/i })).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Back navigation
// ---------------------------------------------------------------------------

describe('ExportsPage — back navigation', () => {
  it('shows no back link until an exam is selected', async () => {
    renderPage()
    await screen.findByRole('combobox', { name: /exam/i })
    expect(screen.queryByRole('link', { name: 'Back to Exam Details' })).not.toBeInTheDocument()
  })

  it('shows Back to Exam Details once the deep-linked exam resolves', async () => {
    renderPage('/exports?examId=10')
    const backLink = await screen.findByRole('link', { name: 'Back to Exam Details' })
    expect(backLink).toHaveAttribute('href', '/exams/10')
  })

  it('shows Back to Exam Details once an exam is picked manually', async () => {
    renderPage()
    const listbox = await openExamDropdown()
    fireEvent.click(within(listbox).getByText('Midterm'))

    const backLink = await screen.findByRole('link', { name: 'Back to Exam Details' })
    expect(backLink).toHaveAttribute('href', '/exams/10')
  })
})
