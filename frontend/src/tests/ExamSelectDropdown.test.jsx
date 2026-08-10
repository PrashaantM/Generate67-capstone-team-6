import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ExamSelectDropdown from '../components/exams/ExamSelectDropdown'

const GROUPED_EXAMS = [
  {
    key: 1,
    label: 'Intro to CS (COSC101)',
    exams: [
      { exam_id: 10, exam_title: 'Midterm', status: 'draft', created_at: '2026-01-15T00:00:00Z', variant_count: 0 },
      { exam_id: 11, exam_title: 'Final', status: 'ready', created_at: '2026-02-20T00:00:00Z', variant_count: 3 },
    ],
  },
  {
    key: 2,
    label: 'Data Structures (COSC211)',
    exams: [
      { exam_id: 20, exam_title: 'Quiz 1', status: 'analytics_available', created_at: '2026-03-01T00:00:00Z', variant_count: 1 },
    ],
  },
]

describe('ExamSelectDropdown', () => {
  it('shows a placeholder when nothing is selected', () => {
    render(<ExamSelectDropdown groupedExams={GROUPED_EXAMS} value="" onChange={vi.fn()} />)
    expect(screen.getByText('— Select an exam —')).toBeInTheDocument()
  })

  it('shows the selected exam title and basic info text in the trigger', () => {
    render(<ExamSelectDropdown groupedExams={GROUPED_EXAMS} value="11" onChange={vi.fn()} />)
    const trigger = screen.getByRole('combobox', { name: /exam/i })
    expect(trigger).toHaveTextContent('Final')
    expect(trigger).toHaveTextContent('ready')
    expect(trigger).toHaveTextContent('3 variants')
  })

  it('shows a loading state and disables the trigger', () => {
    render(<ExamSelectDropdown groupedExams={[]} value="" onChange={vi.fn()} loading />)
    expect(screen.getByText('Loading exams…')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /exam/i })).toBeDisabled()
  })

  it('opens the list grouped by course with a StatusBadge, date, and variant count per row', () => {
    render(<ExamSelectDropdown groupedExams={GROUPED_EXAMS} value="" onChange={vi.fn()} />)

    fireEvent.click(screen.getByRole('combobox', { name: /exam/i }))

    const listbox = screen.getByRole('listbox')
    const group = within(listbox).getByRole('group', { name: 'Intro to CS (COSC101)' })
    expect(within(group).getByText('Midterm')).toBeInTheDocument()
    expect(within(group).getByText('Draft')).toBeInTheDocument()
    expect(within(group).getByText('Final')).toBeInTheDocument()
    expect(within(group).getByText('3 variants')).toBeInTheDocument()

    expect(within(listbox).getByRole('group', { name: 'Data Structures (COSC211)' })).toBeInTheDocument()
  })

  it('selects an exam by clicking its row and closes the list', () => {
    const onChange = vi.fn()
    render(<ExamSelectDropdown groupedExams={GROUPED_EXAMS} value="" onChange={onChange} />)

    fireEvent.click(screen.getByRole('combobox', { name: /exam/i }))
    fireEvent.click(screen.getByText('Quiz 1'))

    expect(onChange).toHaveBeenCalledWith('20')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('shows an empty-state message when no exams match the current filters', () => {
    render(<ExamSelectDropdown groupedExams={[]} value="" onChange={vi.fn()} />)

    fireEvent.click(screen.getByRole('combobox', { name: /exam/i }))

    expect(screen.getByText(/no exams match the current filters/i)).toBeInTheDocument()
  })
})
