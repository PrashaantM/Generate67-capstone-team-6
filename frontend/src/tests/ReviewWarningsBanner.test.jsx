import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ReviewWarningsBanner from '../components/exams/ReviewWarningsBanner'

const validQuestion = {
  exam_question_id: 1,
  question_id: 10,
  question_number: 1,
  marks: 2,
  is_mandatory: false,
}

describe('ReviewWarningsBanner', () => {
  it('shows a success message when there are no issues', () => {
    render(
      <ReviewWarningsBanner
        attachedQuestions={[validQuestion]}
        examInstructions="Answer all questions."
      />
    )

    expect(screen.getByRole('status')).toHaveTextContent('No issues found')
  })

  it('warns when instructions are missing', () => {
    render(
      <ReviewWarningsBanner attachedQuestions={[validQuestion]} examInstructions="" />
    )

    expect(screen.getByRole('alert')).toHaveTextContent('no instructions set')
  })

  it('warns when questions have zero or negative marks', () => {
    render(
      <ReviewWarningsBanner
        attachedQuestions={[
          validQuestion,
          { ...validQuestion, exam_question_id: 2, question_id: 11, marks: 0 },
          { ...validQuestion, exam_question_id: 3, question_id: 12, marks: -1 },
        ]}
        examInstructions="Answer all questions."
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      '2 question(s) have zero or negative marks.'
    )
  })

  it('warns when the same question is attached more than once', () => {
    render(
      <ReviewWarningsBanner
        attachedQuestions={[
          validQuestion,
          { ...validQuestion, exam_question_id: 2 },
        ]}
        examInstructions="Answer all questions."
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      '1 question(s) are attached more than once.'
    )
  })

  it('warns when no questions are attached', () => {
    render(
      <ReviewWarningsBanner attachedQuestions={[]} examInstructions="Answer all questions." />
    )

    expect(screen.getByRole('alert')).toHaveTextContent('No questions are attached')
  })

  it('lists multiple warnings together', () => {
    render(
      <ReviewWarningsBanner
        attachedQuestions={[{ ...validQuestion, marks: 0 }]}
        examInstructions=""
      />
    )

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('no instructions set')
    expect(alert).toHaveTextContent('zero or negative marks')
  })
})
