import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import QuestionWriteInArea from '../components/exams/QuestionWriteInArea'

/**
 * These rules have to match _write_in_area in the backend's routers/exports.py,
 * which draws the same thing on the exported PDF/DOCX. A preview that disagrees
 * with the paper the students receive is worse than no preview.
 */
describe('QuestionWriteInArea', () => {
  it('renders nothing for a question with lettered choices', () => {
    const { container } = render(
      <QuestionWriteInArea questionType="mc" blankKeys={[]} hasOptions />
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('gives a short answer question open space to write in', () => {
    const { container } = render(
      <QuestionWriteInArea questionType="short_answer" blankKeys={[]} hasOptions={false} />
    )

    expect(screen.getByText('Answer:')).toBeInTheDocument()
    // Three ruled lines, matching the exported paper.
    expect(container.querySelectorAll('span[class*="writeInRule"]')).toHaveLength(3)
  })

  it('puts every blank of a fill in the blank question on one row', () => {
    /**
     * Side by side, in the order the sentence above reads them, rather than
     * stacked -- a blank holds a word, not a sentence.
     */
    const { container } = render(
      <QuestionWriteInArea questionType="cloze" blankKeys={['a', 'b']} hasOptions={false} />
    )

    expect(screen.getByText('Answer:')).toBeInTheDocument()
    expect(screen.getByText('(a)')).toBeInTheDocument()
    expect(screen.getByText('(b)')).toBeInTheDocument()
    expect(container.querySelectorAll('span[class*="writeInInlineRule"]')).toHaveLength(2)
    // One row holding both, not a line each.
    expect(container.querySelectorAll('div[class*="writeInInlineRow"]')).toHaveLength(1)
  })

  it('treats a fill in the blank question with no blank keys as a short answer', () => {
    /**
     * A question written with a bare "_____" stores no blank key, so there is
     * nothing to label its slots with.
     */
    const { container } = render(
      <QuestionWriteInArea questionType="cloze" blankKeys={[]} hasOptions={false} />
    )

    expect(screen.getByText('Answer:')).toBeInTheDocument()
    expect(container.querySelectorAll('span[class*="writeInRule"]')).toHaveLength(3)
  })

  it('still writes an area when a question has lost its options for any reason', () => {
    /**
     * Keyed off the absence of choices rather than the type alone, so a
     * multiple choice question with no options left still prints somewhere to
     * write instead of nothing at all. Matches _is_manually_graded.
     */
    render(<QuestionWriteInArea questionType="mc" blankKeys={[]} hasOptions={false} />)

    expect(screen.getByText('Answer:')).toBeInTheDocument()
  })

  it('tolerates a missing blank key list', () => {
    render(<QuestionWriteInArea questionType="cloze" hasOptions={false} />)

    expect(screen.getByText('Answer:')).toBeInTheDocument()
  })
})
