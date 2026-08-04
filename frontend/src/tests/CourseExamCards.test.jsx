import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import CourseExamCards from '../components/dashboard/CourseExamCards'

const EXAM_A = { exam_id: 1, exam_title: 'Midterm 1', exam_date: '2026-10-10', status: 'finalized', question_count: 10, variant_count: 1 }
const EXAM_B = { exam_id: 2, exam_title: 'Midterm 2', exam_date: '2026-11-10', status: 'finalized', question_count: 8, variant_count: 1 }

function renderCards (props) {
  return render(
    <CourseExamCards
      exams={[EXAM_A, EXAM_B]}
      loading={false}
      error=""
      onOpenExam={() => {}}
      {...props}
    />
  )
}

describe('CourseExamCards override controls', () => {
  it('shows Mark Ongoing and Mark Graded when there is no override yet', () => {
    renderCards({ overrides: {} })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(within(card).getByRole('button', { name: 'Mark Ongoing' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Mark Graded' })).toBeInTheDocument()
  })

  it('calls onToggleOverride with the exam and "ongoing" when Mark Ongoing is clicked', () => {
    const onToggleOverride = vi.fn()
    renderCards({ overrides: {}, onToggleOverride })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    fireEvent.click(within(card).getByRole('button', { name: 'Mark Ongoing' }))
    expect(onToggleOverride).toHaveBeenCalledWith(EXAM_A, 'ongoing')
  })

  it('shows a checked Ongoing toggle and Mark Graded once ongoing is set', () => {
    renderCards({ overrides: { 1: { ongoing: true, graded: false, completed: false } } })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(within(card).getByRole('button', { name: '✓ Ongoing' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Mark Graded' })).toBeInTheDocument()
  })

  it('replaces Mark Ongoing with Mark Complete once graded is set', () => {
    renderCards({ overrides: { 1: { ongoing: false, graded: true } } })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(within(card).queryByRole('button', { name: 'Mark Ongoing' })).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Mark Complete' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: '✓ Graded' })).toBeInTheDocument()
  })

  it('calls onMarkComplete with the exam when Mark Complete is clicked', () => {
    const onMarkComplete = vi.fn()
    renderCards({
      overrides: { 1: { ongoing: false, graded: true } },
      onMarkComplete,
    })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    fireEvent.click(within(card).getByRole('button', { name: 'Mark Complete' }))
    expect(onMarkComplete).toHaveBeenCalledWith(EXAM_A)
  })

  it('shows a static Completed indicator and no interactive controls once the exam is really completed', () => {
    renderCards({ exams: [{ ...EXAM_A, status: 'completed' }, EXAM_B], overrides: {} })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(card.querySelector('[class*="overrideTogglePurpleActive"]').textContent).toBe('Completed')
    expect(within(card).queryByRole('button', { name: 'Mark Ongoing' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Mark Graded' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Mark Complete' })).not.toBeInTheDocument()
  })

  it('does not render override controls or a drag handle when showOverrideControls is false', () => {
    renderCards({ overrides: {}, showOverrideControls: false })
    expect(screen.queryByRole('button', { name: 'Mark Ongoing' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Drag to reorder')).not.toBeInTheDocument()
  })

  it('reorders via drag-and-drop and calls onReorder with the new exam_id order', () => {
    const onReorder = vi.fn()
    renderCards({ overrides: {}, onReorder })

    const handles = screen.getAllByLabelText('Drag to reorder')
    expect(handles).toHaveLength(2)

    const secondCard = screen.getByText('Midterm 2').closest('div[class^="_card_"]')
    fireEvent.dragStart(handles[1])
    fireEvent.dragOver(screen.getByText('Midterm 1').closest('div[class^="_card_"]'))
    fireEvent.drop(screen.getByText('Midterm 1').closest('div[class^="_card_"]'))

    expect(onReorder).toHaveBeenCalledWith([2, 1])
    expect(secondCard).toBeInTheDocument()
  })
})
