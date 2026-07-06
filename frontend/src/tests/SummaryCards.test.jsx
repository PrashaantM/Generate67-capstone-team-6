import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { it, describe, expect } from 'vitest'
import {
  CourseSummaryCard,
  QuestionBanksSummaryCard,
  UpcomingExamsSummaryCard,
} from '../pages/SummaryCards'

const MOCK_COURSES = [
  { course_id: 1, course_name: 'Intro to CS', course_code: 'COSC101', status: 'active' },
  { course_id: 2, course_name: 'Data Structures', course_code: 'COSC221', status: 'archived' },
]

const MOCK_BANKS = [
  { bank_id: 1, bank_name: 'Algorithms Bank', status: 'active', question_count: 10 },
  { bank_id: 2, bank_name: 'Arrays & Sorting', status: 'active', question_count: 5 },
]

const MOCK_EXAMS = [
  { exam_id: 1, exam_title: 'Midterm 1', exam_date: '2026-08-01', status: 'finalized' },
  { exam_id: 2, exam_title: 'Final Exam', exam_date: '2026-12-15', status: 'draft' },
]

// courses summary card

describe('CourseSummaryCard', () => {
  describe('populated state', () => {
    it('renders card title', () => {
      render(<CourseSummaryCard courses={MOCK_COURSES} />)
      expect(screen.getByText('Active Courses')).toBeInTheDocument()
    })

    it('renders all course names', () => {
      render(<CourseSummaryCard courses={MOCK_COURSES} />)
      expect(screen.getByText('Intro to CS')).toBeInTheDocument()
      expect(screen.getByText('Data Structures')).toBeInTheDocument()
    })

    it('renders course codes as sub text', () => {
      render(<CourseSummaryCard courses={MOCK_COURSES} />)
      expect(screen.getByText('COSC101')).toBeInTheDocument()
      expect(screen.getByText('COSC221')).toBeInTheDocument()
    })

    it('renders active status badge', () => {
      render(<CourseSummaryCard courses={MOCK_COURSES} />)
      const activeRow = screen.getByText('Intro to CS').closest('li')
      expect(within(activeRow).getByText('active')).toBeInTheDocument()
    })

    it('renders archived status badge', () => {
      render(<CourseSummaryCard courses={MOCK_COURSES} />)
      const archivedRow = screen.getByText('Data Structures').closest('li')
      expect(within(archivedRow).getByText('archived')).toBeInTheDocument()
    })

    it('does not render the empty state message', () => {
      render(<CourseSummaryCard courses={MOCK_COURSES} />)
      expect(screen.queryByText('No active courses available')).not.toBeInTheDocument()
    })
  })

  describe('empty state', () => {
    it('renders empty state message when courses is empty array', () => {
      render(<CourseSummaryCard courses={[]} />)
      expect(screen.getByText('No active courses available')).toBeInTheDocument()
    })

    it('does not render any list items when courses is empty', () => {
      render(<CourseSummaryCard courses={[]} />)
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    })
  })

  describe('missing prop state', () => {
    it('renders without crashing when prop is omitted', () => {
      expect(() => render(<CourseSummaryCard />)).not.toThrow()
    })

    it('shows empty state message when prop is omitted', () => {
      render(<CourseSummaryCard />)
      expect(screen.getByText('No active courses available')).toBeInTheDocument()
    })
  })
})




// QB card

describe('QuestionBanksSummaryCard', () => {
  describe('populated state', () => {
    it('renders card title', () => {
      render(<QuestionBanksSummaryCard banks={MOCK_BANKS} />)
      expect(screen.getByText('Question Banks')).toBeInTheDocument()
    })

    it('renders all bank names', () => {
      render(<QuestionBanksSummaryCard banks={MOCK_BANKS} />)
      expect(screen.getByText('Algorithms Bank')).toBeInTheDocument()
      expect(screen.getByText('Arrays & Sorting')).toBeInTheDocument()
    })

    it('renders question count for each bank', () => {
      render(<QuestionBanksSummaryCard banks={MOCK_BANKS} />)
      expect(screen.getByText('10 questions')).toBeInTheDocument()
      expect(screen.getByText('5 questions')).toBeInTheDocument()
    })

    it('does not render the empty state message', () => {
      render(<QuestionBanksSummaryCard banks={MOCK_BANKS} />)
      expect(screen.queryByText('No question banks available')).not.toBeInTheDocument()
    })
  })

  describe('empty state', () => {
    it('renders empty state message when banks is empty array', () => {
      render(<QuestionBanksSummaryCard banks={[]} />)
      expect(screen.getByText('No question banks available')).toBeInTheDocument()
    })

    it('does not render any list items when banks is empty', () => {
      render(<QuestionBanksSummaryCard banks={[]} />)
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    })
  })

  describe('missing prop state', () => {
    it('renders without crashing when prop is omitted', () => {
      expect(() => render(<QuestionBanksSummaryCard />)).not.toThrow()
    })

    it('shows empty state message when prop is omitted', () => {
      render(<QuestionBanksSummaryCard />)
      expect(screen.getByText('No question banks available')).toBeInTheDocument()
    })
  })
})

// upcoming exams card

describe('UpcomingExamsSummaryCard', () => {
  describe('populated state', () => {
    it('renders card title', () => {
      render(<UpcomingExamsSummaryCard exams={MOCK_EXAMS} />)
      expect(screen.getByText('Upcoming Exams')).toBeInTheDocument()
    })

    it('renders all exam titles', () => {
      render(<UpcomingExamsSummaryCard exams={MOCK_EXAMS} />)
      expect(screen.getByText('Midterm 1')).toBeInTheDocument()
      expect(screen.getByText('Final Exam')).toBeInTheDocument()
    })

    it('renders formatted exam date', () => {
      render(<UpcomingExamsSummaryCard exams={MOCK_EXAMS} />)
      expect(screen.getByText('Aug 1, 2026')).toBeInTheDocument()
    })

    it('renders finalized badge on the correct exam row', () => {
      render(<UpcomingExamsSummaryCard exams={MOCK_EXAMS} />)
      const midtermRow = screen.getByText('Midterm 1').closest('li')
      expect(within(midtermRow).getByText('finalized')).toBeInTheDocument()
    })

    it('renders draft badge on the correct exam row', () => {
      render(<UpcomingExamsSummaryCard exams={MOCK_EXAMS} />)
      const finalRow = screen.getByText('Final Exam').closest('li')
      expect(within(finalRow).getByText('draft')).toBeInTheDocument()
    })

    it('does not render the empty state message', () => {
      render(<UpcomingExamsSummaryCard exams={MOCK_EXAMS} />)
      expect(screen.queryByText('No upcoming exams scheduled')).not.toBeInTheDocument()
    })
  })

  describe('empty state', () => {
    it('renders empty state message when exams is empty array', () => {
      render(<UpcomingExamsSummaryCard exams={[]} />)
      expect(screen.getByText('No upcoming exams scheduled')).toBeInTheDocument()
    })

    it('does not render any list items when exams is empty', () => {
      render(<UpcomingExamsSummaryCard exams={[]} />)
      expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    })
  })

  describe('missing prop state', () => {
    it('renders without crashing when prop is omitted', () => {
      expect(() => render(<UpcomingExamsSummaryCard />)).not.toThrow()
    })

    it('shows empty state message when prop is omitted', () => {
      render(<UpcomingExamsSummaryCard />)
      expect(screen.getByText('No upcoming exams scheduled')).toBeInTheDocument()
    })
  })
})
