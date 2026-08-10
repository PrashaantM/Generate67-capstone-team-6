import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ExamFrontPage from '../components/exams/ExamFrontPage'

describe('ExamFrontPage — read-only', () => {
  it('renders course/date/marks and a variant label', () => {
    render(
      <ExamFrontPage
        courseName="Intro to CS"
        offeringSection="001"
        offeringTerm="Winter"
        offeringYear={2026}
        examTitle="Midterm 1"
        examDate="2026-10-15"
        totalMarks={100}
        variantLabel="V1"
      />
    )
    expect(screen.getByText('Intro to CS')).toBeInTheDocument()
    expect(screen.getByText(/Winter 2026/)).toBeInTheDocument()
    expect(screen.getByText('Midterm 1')).toBeInTheDocument()
    expect(screen.getByText('— V1')).toBeInTheDocument()
    expect(screen.getByText('100')).toBeInTheDocument()
  })

  it('renders custom instructions', () => {
    render(<ExamFrontPage examTitle="Exam" instructions="<p>Bring a <b>calculator</b>.</p>" />)
    expect(screen.getByText('calculator').tagName).toBe('B')
  })

  it.each([null, '', '<p></p>', '<p><br></p>'])(
    'drops the instructions section entirely when there are none (%s)',
    (instructions) => {
      /**
       * Heading and all. A heading over a line saying there is nothing to read
       * is wasted space on paper a student works through, so the exported PDF
       * and DOCX omit it -- see _front_page_sections in the backend's
       * routers/exports.py -- and this page has to agree with the paper.
       *
       * The tag-only cases are what an emptied rich-text field leaves behind.
       */
      render(<ExamFrontPage examTitle="Exam" instructions={instructions} />)

      expect(screen.queryByText('Instructions to Students')).not.toBeInTheDocument()
      expect(
        screen.queryByText('No additional instructions have been provided for this exam.')
      ).not.toBeInTheDocument()
      // The sections whose defaults are real content still render.
      expect(screen.getByText('Standard Rules')).toBeInTheDocument()
    }
  )

  it('still offers the instructions field when the page is editable', () => {
    /** An instructor needs somewhere to type even when it is empty. */
    render(<ExamFrontPage examTitle="Exam" instructions={null} editable />)

    expect(screen.getByLabelText('Instructions to Students')).toBeInTheDocument()
  })

  it('shows the instructions when an instructor wrote some', () => {
    render(<ExamFrontPage examTitle="Exam" instructions="<p>Bring a calculator.</p>" />)

    expect(screen.getByText('Instructions to Students')).toBeInTheDocument()
    expect(screen.getByText('Bring a calculator.')).toBeInTheDocument()
  })

  it('renders the default four standard rules when not customized', () => {
    render(<ExamFrontPage examTitle="Exam" standardRules={null} />)
    expect(screen.getByText('This exam paper must not be removed from the examination room.')).toBeInTheDocument()
    expect(screen.getByText('Do not open this exam until you are instructed to begin.')).toBeInTheDocument()
  })

  it('renders custom standard rules instead of the defaults when provided', () => {
    render(<ExamFrontPage examTitle="Exam" standardRules="<ul><li>Bring your student ID.</li></ul>" />)
    expect(screen.getByText('Bring your student ID.')).toBeInTheDocument()
    expect(screen.queryByText('This exam paper must not be removed from the examination room.')).not.toBeInTheDocument()
  })

  it('renders the default academic integrity statement when not customized', () => {
    render(<ExamFrontPage examTitle="Exam" integrityStatement={null} />)
    expect(screen.getByText(/Academic Integrity Policy/)).toBeInTheDocument()
  })

  it('renders a custom academic integrity statement instead of the default', () => {
    render(<ExamFrontPage examTitle="Exam" integrityStatement="<p>Custom pledge text.</p>" />)
    expect(screen.getByText('Custom pledge text.')).toBeInTheDocument()
    expect(screen.queryByText(/Academic Integrity Policy/)).not.toBeInTheDocument()
  })

  it('does not render any input/textarea/contenteditable element', () => {
    const { container } = render(<ExamFrontPage examTitle="Exam" />)
    expect(container.querySelector('input, textarea, [contenteditable]')).not.toBeInTheDocument()
  })
})

describe('ExamFrontPage — editable', () => {
  // Consolidated into as few render() calls as this file makes -- mounting
  // several ExamFrontPage instances back to back (each with three Tiptap
  // editors: Instructions/Standard Rules/Integrity Statement) races their
  // async init/teardown against React's test-mode scheduler and throws
  // "Should not already be working" under jsdom. Not a production issue
  // (multiple independent Tiptap editors mounting/unmounting is normal and
  // was verified working in a real browser during development) -- purely a
  // jsdom/test-timing artifact from this file's specific sequence of renders.
  it('wires the title input and renders rich-text editors for Instructions/Standard Rules/Integrity Statement', async () => {
    const onExamTitleChange = vi.fn()
    render(
      <ExamFrontPage
        examTitle="Midterm 1"
        editable
        instructions="<p>Answer all questions.</p>"
        onExamTitleChange={onExamTitleChange}
      />
    )

    const titleInput = await screen.findByLabelText('Exam title')
    expect(titleInput).toHaveValue('Midterm 1')
    fireEvent.change(titleInput, { target: { value: 'Midterm 1 (Revised)' } })
    expect(onExamTitleChange).toHaveBeenCalledWith('Midterm 1 (Revised)')

    expect(await screen.findByLabelText('Instructions to Students')).toHaveAttribute('contenteditable', 'true')
    expect(screen.getByLabelText('Standard Rules')).toHaveAttribute('contenteditable', 'true')
    expect(screen.getByLabelText('Academic Integrity Statement')).toHaveAttribute('contenteditable', 'true')
  })

  it('disables the title input and rich-text editors when disabled, and autofocuses the requested field', async () => {
    render(<ExamFrontPage examTitle="Exam" editable disabled={false} autoFocusField="title" />)
    expect(await screen.findByLabelText('Exam title')).toHaveFocus()

    render(<ExamFrontPage examTitle="Exam" editable disabled />)
    expect(await screen.findAllByLabelText('Exam title')).not.toHaveLength(0)
    const disabledTitleInput = screen.getAllByLabelText('Exam title').at(-1)
    expect(disabledTitleInput).toBeDisabled()
    const disabledInstructions = screen.getAllByLabelText('Instructions to Students').at(-1)
    expect(disabledInstructions).toHaveAttribute('contenteditable', 'false')
  })
})
