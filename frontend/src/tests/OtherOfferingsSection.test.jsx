import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({
  duplicateExam: vi.fn(),
  getBackendErrorMessage: vi.fn((error, fallback) => {
    const detail = error?.response?.data?.detail
    return typeof detail === 'string' ? detail : fallback
  }),
}))

import { duplicateExam } from '../api/client'
import OtherOfferingsSection from '../components/dashboard/OtherOfferingsSection'

const CURRENT_OFFERING = { offering_id: 1, section: '001', term: 'Winter', year: 2026 }

function makeExam (overrides) {
  return {
    exam_id: 10,
    exam_title: 'Midterm 1',
    offering_id: 2,
    status: 'draft',
    offering_status: 'active',
    offering_section: '002',
    offering_term: 'Winter',
    offering_year: 2026,
    created_by_user_id: 7,
    created_by_first_name: 'Jordan',
    created_by_last_name: 'Lee',
    ...overrides,
  }
}

const ARCHIVED_OFFERING_EXAM = makeExam({
  exam_id: 11,
  exam_title: 'Final 2024',
  offering_status: 'archived',
  offering_term: 'Fall',
  offering_year: 2024,
  offering_section: '001',
})
const OTHER_SECTION_EXAM = makeExam({ exam_id: 12, exam_title: 'Midterm 2' })
const OTHER_SECTION_ARCHIVED_EXAM = makeExam({
  exam_id: 13,
  exam_title: 'Quiz 3',
  status: 'archived',
})

function renderSection (props) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={
            <OtherOfferingsSection
              exams={[]}
              currentOffering={CURRENT_OFFERING}
              onOpenExam={() => {}}
              {...props}
            />
          }
        />
        <Route path="/exams/:examId" element={<p>Exam page opened</p>} />
      </Routes>
    </MemoryRouter>
  )
}

// The rendered row is the section's own element, not the whole group, so
// scoping assertions to it keeps a title match from picking up a sibling.
function rowFor (title) {
  return screen.getByText(title).closest('div[class^="_row_"]')
}

function groupFor (heading) {
  return screen.getByText(heading).closest('div[class^="_group_"]')
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('OtherOfferingsSection bucketing', () => {
  it('stays visible with an empty message when there are no other-offering exams', () => {
    renderSection({ exams: [] })
    expect(screen.getByText('Other Offerings')).toBeInTheDocument()
    expect(
      screen.getByText('Exams from archived offerings or other sections will show up here.')
    ).toBeInTheDocument()
  })

  it('files an exam from an archived offering under Archived Offerings with its term label', () => {
    renderSection({ exams: [ARCHIVED_OFFERING_EXAM] })

    const group = groupFor('Archived Offerings')
    expect(within(group).getByText('Final 2024')).toBeInTheDocument()
    expect(within(group).getByText('Fall 2024 · Section 001')).toBeInTheDocument()
  })

  it('files a live sibling section under Other Sections with its section and creator', () => {
    renderSection({ exams: [OTHER_SECTION_EXAM] })

    const group = groupFor('Other Sections')
    expect(within(group).getByText('Midterm 2')).toBeInTheDocument()
    expect(within(group).getByText('Section 002')).toBeInTheDocument()
    expect(within(group).getByText('Jordan Lee')).toBeInTheDocument()
  })

  it('files an archived exam from a live sibling section under Other Sections (Archived) with a badge', () => {
    renderSection({ exams: [OTHER_SECTION_ARCHIVED_EXAM] })

    const group = groupFor('Other Sections (Archived)')
    expect(within(group).getByText('Quiz 3')).toBeInTheDocument()
    expect(within(group).getByText('Archived')).toBeInTheDocument()
  })

  it('puts an archived exam in an archived offering under Archived Offerings, not the archived-section group', () => {
    renderSection({
      exams: [{ ...ARCHIVED_OFFERING_EXAM, status: 'archived' }],
    })

    expect(within(groupFor('Archived Offerings')).getByText('Final 2024')).toBeInTheDocument()
    expect(screen.queryByText('Other Sections (Archived)')).not.toBeInTheDocument()
  })

  it('shows only the groups that have exams', () => {
    renderSection({ exams: [OTHER_SECTION_EXAM] })

    expect(screen.getByText('Other Sections')).toBeInTheDocument()
    expect(screen.queryByText('Archived Offerings')).not.toBeInTheDocument()
    expect(screen.queryByText('Other Sections (Archived)')).not.toBeInTheDocument()
  })

  it('opens an exam when its row is clicked', () => {
    const onOpenExam = vi.fn()
    renderSection({ exams: [OTHER_SECTION_EXAM], onOpenExam })

    fireEvent.click(screen.getByText('Midterm 2'))

    expect(onOpenExam).toHaveBeenCalledWith(OTHER_SECTION_EXAM)
  })
})

describe('OtherOfferingsSection duplicate', () => {
  it('duplicates a draft into the currently selected offering without prompting', async () => {
    duplicateExam.mockResolvedValue({ data: { exam_id: 55 } })
    renderSection({ exams: [OTHER_SECTION_EXAM] })

    fireEvent.click(within(rowFor('Midterm 2')).getByRole('button', { name: 'Duplicate' }))

    await waitFor(() => {
      expect(duplicateExam).toHaveBeenCalledWith(12, {
        keep_variants: false,
        target_offering_id: 1,
      })
    })
    expect(await screen.findByText('Exam page opened')).toBeInTheDocument()
  })

  it('asks about variants first for a ready exam and forwards the choice', async () => {
    duplicateExam.mockResolvedValue({ data: { exam_id: 56 } })
    renderSection({ exams: [{ ...OTHER_SECTION_EXAM, status: 'ready' }] })

    fireEvent.click(within(rowFor('Midterm 2')).getByRole('button', { name: 'Duplicate' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(duplicateExam).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Keep Variants' }))

    await waitFor(() => {
      expect(duplicateExam).toHaveBeenCalledWith(12, {
        keep_variants: true,
        target_offering_id: 1,
      })
    })
  })

  it('surfaces the backend message when a duplicate fails', async () => {
    duplicateExam.mockRejectedValue({
      response: { data: { detail: 'Archived course offerings cannot be modified' } },
    })
    renderSection({ exams: [OTHER_SECTION_EXAM] })

    fireEvent.click(within(rowFor('Midterm 2')).getByRole('button', { name: 'Duplicate' }))

    expect(
      await screen.findByText('Archived course offerings cannot be modified')
    ).toBeInTheDocument()
  })

  it('disables Duplicate when no offering is selected to copy into', () => {
    renderSection({ exams: [OTHER_SECTION_EXAM], currentOffering: null })

    expect(within(rowFor('Midterm 2')).getByRole('button', { name: 'Duplicate' })).toBeDisabled()
  })
})
