import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import CourseExamCards from '../components/dashboard/CourseExamCards'

function todayStr () {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

const OTHER_DATE = '2099-01-01'

const EXAM_A = { exam_id: 1, exam_title: 'Midterm 1', exam_date: OTHER_DATE, status: 'finalized', question_count: 10, variant_count: 1 }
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

describe('CourseExamCards automatic status and controls', () => {
  it('does not show an Ongoing pill for a finalized exam whose date is not today', () => {
    renderCards({})
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(within(card).queryByText('Ongoing')).not.toBeInTheDocument()
  })

  it('shows an Ongoing pill for a finalized exam whose date is today and calls onPinExam', () => {
    const onPinExam = vi.fn()
    renderCards({
      exams: [{ ...EXAM_A, exam_date: todayStr() }, EXAM_B],
      onPinExam,
    })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(within(card).getByText('Ongoing')).toBeInTheDocument()
    expect(onPinExam).toHaveBeenCalledWith(1)
  })

  it.each(['draft', 'completed', 'archived', 'analytics_available'])(
    'does not auto-pin a %s exam dated today unless it is already in pinnedIds',
    (status) => {
      const onPinExam = vi.fn()
      renderCards({
        exams: [{ ...EXAM_A, status, exam_date: todayStr() }, EXAM_B],
        onPinExam,
      })
      const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
      expect(within(card).queryByText('Ongoing')).not.toBeInTheDocument()
      expect(onPinExam).not.toHaveBeenCalled()
      // Not automatically pinned to the top either -- original order preserved.
      expect(screen.getAllByText(/Midterm/)[0]).toHaveTextContent('Midterm 1')
    }
  )

  it('keeps a non-finalized exam dated today pinned to the top when it is already in pinnedIds', () => {
    renderCards({
      exams: [{ ...EXAM_A, status: 'completed', exam_date: todayStr() }, EXAM_B],
      pinnedIds: { 1: true },
    })
    const cards = screen.getAllByText(/Midterm/).map((el) => el.closest('div[class^="_card_"]'))
    expect(within(cards[0]).getByText('Midterm 1')).toBeInTheDocument()
  })

  it('does not call onPinExam again once the exam is already pinned', () => {
    const onPinExam = vi.fn()
    renderCards({
      exams: [{ ...EXAM_A, exam_date: todayStr() }, EXAM_B],
      pinnedIds: { 1: true },
      onPinExam,
    })
    expect(onPinExam).not.toHaveBeenCalled()
  })

  it('keeps a pinned exam at the top even once its date is no longer today', () => {
    renderCards({ pinnedIds: { 2: true } })
    const cards = screen.getAllByText(/Midterm/).map((el) => el.closest('div[class^="_card_"]'))
    expect(within(cards[0]).getByText('Midterm 2')).toBeInTheDocument()
  })

  it('shows a Graded pill when the exam status is analytics_available', () => {
    renderCards({ exams: [{ ...EXAM_A, status: 'analytics_available' }, EXAM_B] })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(within(card).getByText('Graded')).toBeInTheDocument()
  })

  it('never renders Mark Ongoing or Mark Graded buttons', () => {
    renderCards({})
    expect(screen.queryByRole('button', { name: /Mark Ongoing/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark Graded/ })).not.toBeInTheDocument()
  })

  it('never renders an Open Exam button', () => {
    renderCards({})
    expect(screen.queryByRole('button', { name: /Open Exam/ })).not.toBeInTheDocument()
  })

  it('shows Mark Complete for an ongoing (finalized, dated today) exam and calls onMarkComplete when clicked', () => {
    const onMarkComplete = vi.fn()
    const ongoingExam = { ...EXAM_A, exam_date: todayStr() }
    renderCards({ exams: [ongoingExam, EXAM_B], onMarkComplete })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    fireEvent.click(within(card).getByRole('button', { name: 'Mark Complete' }))
    expect(onMarkComplete).toHaveBeenCalledWith(ongoingExam)
  })

  it('does not show Mark Complete for a finalized exam that is not ongoing', () => {
    renderCards({})
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(within(card).queryByRole('button', { name: 'Mark Complete' })).not.toBeInTheDocument()
  })

  it('shows a static Completed indicator and no interactive controls once the exam is really completed', () => {
    renderCards({ exams: [{ ...EXAM_A, status: 'completed' }, EXAM_B] })
    const card = screen.getByText('Midterm 1').closest('div[class^="_card_"]')
    expect(card.querySelector('[class*="overrideTogglePurpleActive"]').textContent).toBe('Completed')
    expect(within(card).queryByRole('button', { name: 'Mark Complete' })).not.toBeInTheDocument()
  })

  it('does not render override controls or a drag handle when showOverrideControls is false', () => {
    renderCards({ showOverrideControls: false })
    expect(screen.queryByRole('button', { name: 'Mark Complete' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Drag to reorder')).not.toBeInTheDocument()
  })

  it('reorders via drag-and-drop and calls onReorder with the new exam_id order', () => {
    const onReorder = vi.fn()
    renderCards({ onReorder })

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
