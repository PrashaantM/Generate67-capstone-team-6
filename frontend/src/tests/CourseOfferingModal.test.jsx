import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import CourseOfferingModal from '../components/courseOffering/CourseOfferingModal'

const offering = {
  offering_id: 10,
  course_id: 1,
  term: 'Winter Term 1',
  year: 2026,
  section: '001',
  start_date: '2026-09-01',
  end_date: '2026-12-15',
  status: 'active',
}

function renderModal(props = {}) {
  const onSubmit = props.onSubmit ?? vi.fn()
  const onClose = props.onClose ?? vi.fn()
  render(
    <CourseOfferingModal
      courseId="1"
      saving={false}
      error=""
      {...props}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  )
  return { onSubmit, onClose }
}

it('shows Create Course Offering as the heading when creating', () => {
  renderModal()
  expect(screen.getByRole('heading', { name: 'Create Course Offering' })).toBeInTheDocument()
})

it('shows Edit Course Offering and pre-fills fields when editing', () => {
  renderModal({ offering })

  expect(screen.getByRole('heading', { name: 'Edit Course Offering' })).toBeInTheDocument()
  expect(screen.getByLabelText('Winter Term 1')).toBeChecked()
  expect(screen.getByLabelText(/year/i)).toHaveValue(2026)
  expect(screen.getByLabelText(/section/i)).toHaveValue('001')
})

it('submits a create payload built from the form fields', async () => {
  const user = userEvent.setup()
  const { onSubmit } = renderModal()

  await user.click(screen.getByLabelText('Winter Term 1'))
  await user.type(screen.getByLabelText(/year/i), '2026')
  await user.type(screen.getByLabelText(/section/i), '001')
  await user.type(screen.getByLabelText(/start date/i), '2026-09-01')
  await user.type(screen.getByLabelText(/end date/i), '2026-12-15')

  await user.click(screen.getByRole('button', { name: /create offering/i }))

  expect(onSubmit).toHaveBeenCalledWith({
    course_id: 1,
    term: 'Winter Term 1',
    year: 2026,
    section: '001',
    start_date: '2026-09-01',
    end_date: '2026-12-15',
  })
})

it('joins multiple selected terms with "and"', async () => {
  const user = userEvent.setup()
  const { onSubmit } = renderModal()

  await user.click(screen.getByLabelText('Winter Term 1'))
  await user.click(screen.getByLabelText('Winter Term 2'))
  await user.type(screen.getByLabelText(/year/i), '2026')
  await user.type(screen.getByLabelText(/section/i), '001')

  await user.click(screen.getByRole('button', { name: /create offering/i }))

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ term: 'Winter Term 1 and Winter Term 2' })
  )
})

it('submits an update payload when editing', async () => {
  const user = userEvent.setup()
  const { onSubmit } = renderModal({ offering })

  const sectionInput = screen.getByLabelText(/section/i)
  await user.clear(sectionInput)
  await user.type(sectionInput, '003')

  await user.click(screen.getByRole('button', { name: /save offering/i }))

  expect(onSubmit).toHaveBeenCalledWith({
    course_id: 1,
    term: 'Winter Term 1',
    year: 2026,
    section: '003',
    start_date: '2026-09-01',
    end_date: '2026-12-15',
  })
})

it('disables the submit button until at least one term is selected', async () => {
  const user = userEvent.setup()
  renderModal()

  const submitButton = screen.getByRole('button', { name: /create offering/i })
  expect(submitButton).toBeDisabled()

  await user.click(screen.getByLabelText('Winter Term 1'))
  expect(submitButton).not.toBeDisabled()
})

it('shows a backend error message when provided', () => {
  renderModal({ error: 'A course offering with this section, term, and year already exists.' })

  expect(
    screen.getByText('A course offering with this section, term, and year already exists.')
  ).toBeInTheDocument()
})

it('disables the form and shows Saving... while saving', () => {
  renderModal({ saving: true })

  expect(screen.getByRole('button', { name: 'Saving...' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
})

it('calls onClose when Cancel is clicked', async () => {
  const user = userEvent.setup()
  const { onClose } = renderModal()

  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(onClose).toHaveBeenCalledOnce()
})
