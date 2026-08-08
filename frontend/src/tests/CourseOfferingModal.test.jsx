import React from 'react'
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import CourseOfferingModal from '../components/courseOffering/CourseOfferingModal'
import {
  fetchNextCourseOfferingSection,
  fetchTermTemplates,
} from '../api/courses'

vi.mock('../api/courses', () => ({
  fetchTermTemplates: vi.fn(),
  fetchNextCourseOfferingSection: vi.fn(),
}))

const TEMPLATES_2026 = [
  { term: 'Winter Term 1', start_date: '2026-09-08', end_date: '2026-12-04' },
  { term: 'Winter Term 2', start_date: '2027-01-05', end_date: '2027-04-13' },
  { term: 'Summer Term 1', start_date: '2026-05-01', end_date: '2026-06-30' },
  { term: 'Summer Term 2', start_date: '2026-07-01', end_date: '2026-08-31' },
  { term: 'Summer Term 1 and Summer Term 2', start_date: '2026-05-01', end_date: '2026-08-31' },
]

const TEMPLATES_2027 = [
  { term: 'Winter Term 1', start_date: '2027-09-07', end_date: '2027-12-03' },
  { term: 'Winter Term 2', start_date: '2028-01-04', end_date: '2028-04-12' },
  { term: 'Summer Term 1', start_date: '2027-05-01', end_date: '2027-06-30' },
  { term: 'Summer Term 2', start_date: '2027-07-01', end_date: '2027-08-31' },
  { term: 'Summer Term 1 and Summer Term 2', start_date: '2027-05-01', end_date: '2027-08-31' },
]

const TEMPLATES_2025 = [
  { term: 'Winter Term 1', start_date: '2025-09-02', end_date: '2025-11-28' },
  { term: 'Winter Term 2', start_date: '2026-01-06', end_date: '2026-04-14' },
  { term: 'Summer Term 1', start_date: '2025-05-01', end_date: '2025-06-30' },
  { term: 'Summer Term 2', start_date: '2025-07-01', end_date: '2025-08-31' },
  { term: 'Summer Term 1 and Summer Term 2', start_date: '2025-05-01', end_date: '2025-08-31' },
]

// Lets a test control exactly when a mocked fetchTermTemplates call resolves,
// so responses can be resolved out of the order their requests were sent in.
function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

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

beforeEach(() => {
  fetchTermTemplates.mockReset()
  fetchTermTemplates.mockResolvedValue({ data: TEMPLATES_2026 })

  fetchNextCourseOfferingSection.mockReset()
  fetchNextCourseOfferingSection.mockResolvedValue({
    data: {
      course_id: 1,
      term: 'Winter Term 1',
      year: 2026,
      section: '001',
    },
  })
})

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

function getTermSelect() {
  return screen.getByRole('combobox', { name: /^Term$/i })
}

function getYearInput() {
  return screen.getByRole('spinbutton', { name: /year/i })
}

function getSectionInput() {
  return screen.getByRole('textbox', { name: /section/i })
}

// MiniCalendar renders both a text input and an "Open calendar" button inside
// the wrapping <label>, so getByLabelText matches both — scope to the text
// input specifically.
function getStartDateInput() {
  return within(
    screen.getByText('Start date').closest('label')
  ).getByPlaceholderText('YYYY-MM-DD')
}

function getEndDateInput() {
  return within(
    screen.getByText('End date').closest('label')
  ).getByPlaceholderText('YYYY-MM-DD')
}

it('shows Create Course Offering as the heading when creating', () => {
  renderModal()

  expect(
    screen.getByRole('heading', { name: 'Create Course Offering' })
  ).toBeInTheDocument()
})

it('shows Edit Course Offering and pre-fills fields when editing', () => {
  renderModal({ offering })

  expect(
    screen.getByRole('heading', { name: 'Edit Course Offering' })
  ).toBeInTheDocument()

  expect(getTermSelect()).toHaveValue('Winter Term 1')
  expect(getYearInput()).toHaveValue(2026)
  expect(getSectionInput()).toHaveValue('001')
  expect(getStartDateInput()).toHaveValue('2026-09-01')
  expect(getEndDateInput()).toHaveValue('2026-12-15')
})

it('auto-fills Start/End dates from the term template once a term and year are chosen', async () => {
  const user = userEvent.setup()

  renderModal()

  await user.selectOptions(getTermSelect(), 'Winter Term 1')
  await user.type(getYearInput(), '2026')

  // Move focus off Year so its onBlur template lookup runs.
  await user.click(getSectionInput())

  expect(fetchTermTemplates).toHaveBeenCalledWith(2026)

  await waitFor(() =>
    expect(getStartDateInput()).toHaveValue('2026-09-08')
  )

  expect(getEndDateInput()).toHaveValue('2026-12-04')
})

it('auto-fills dates immediately when a term is chosen after the year is already known', async () => {
  const user = userEvent.setup()

  renderModal()

  await user.type(getYearInput(), '2026')
  await user.click(getSectionInput())

  await waitFor(() =>
    expect(fetchTermTemplates).toHaveBeenCalledWith(2026)
  )

  await user.selectOptions(getTermSelect(), 'Summer Term 1')

  expect(getStartDateInput()).toHaveValue('2026-05-01')
  expect(getEndDateInput()).toHaveValue('2026-06-30')
})

it('applies template dates for a term picked while the year lookup is still in flight', async () => {
  const user = userEvent.setup()
  const request = deferred()

  fetchTermTemplates.mockReturnValueOnce(request.promise)

  renderModal()

  await user.type(getYearInput(), '2026')
  await user.click(getSectionInput())

  expect(fetchTermTemplates).toHaveBeenCalledWith(2026)

  // The term is only chosen after the year request has already gone out —
  // the response must still be applied against this, not an empty term.
  await user.selectOptions(getTermSelect(), 'Summer Term 1')

  request.resolve({ data: TEMPLATES_2026 })

  await waitFor(() =>
    expect(getStartDateInput()).toHaveValue('2026-05-01')
  )

  expect(getEndDateInput()).toHaveValue('2026-06-30')
})

it('ignores an older year request that resolves after a newer one', async () => {
  const user = userEvent.setup()
  const olderRequest = deferred()
  const newerRequest = deferred()

  fetchTermTemplates.mockReturnValueOnce(olderRequest.promise)
  fetchTermTemplates.mockReturnValueOnce(newerRequest.promise)

  renderModal()

  await user.selectOptions(getTermSelect(), 'Winter Term 1')

  const yearInput = getYearInput()

  await user.type(yearInput, '2025')
  fireEvent.blur(yearInput)

  await user.clear(yearInput)
  await user.type(yearInput, '2026')
  fireEvent.blur(yearInput)

  expect(fetchTermTemplates).toHaveBeenNthCalledWith(1, 2025)
  expect(fetchTermTemplates).toHaveBeenNthCalledWith(2, 2026)

  newerRequest.resolve({ data: TEMPLATES_2026 })

  await waitFor(() =>
    expect(getStartDateInput()).toHaveValue('2026-09-08')
  )

  expect(getEndDateInput()).toHaveValue('2026-12-04')

  olderRequest.resolve({ data: TEMPLATES_2025 })

  await new Promise((resolve) => setTimeout(resolve, 0))

  expect(getStartDateInput()).toHaveValue('2026-09-08')
  expect(getEndDateInput()).toHaveValue('2026-12-04')
})

it('keeps Start/End dates manually editable after auto-fill', async () => {
  const user = userEvent.setup()

  renderModal()

  await user.selectOptions(getTermSelect(), 'Winter Term 1')
  await user.type(getYearInput(), '2026')
  await user.click(getSectionInput())

  await waitFor(() =>
    expect(getStartDateInput()).toHaveValue('2026-09-08')
  )

  const startInput = getStartDateInput()

  fireEvent.change(startInput, {
    target: { value: '2026-09-10' },
  })
  fireEvent.blur(startInput)

  expect(startInput).toHaveValue('2026-09-10')
})

it('shows the automatically generated section when creating', async () => {
  const user = userEvent.setup()

  renderModal()

  await user.selectOptions(getTermSelect(), 'Winter Term 1')
  await user.type(getYearInput(), '2026')

  await waitFor(() =>
    expect(fetchNextCourseOfferingSection).toHaveBeenCalledWith(
      '1',
      'Winter Term 1',
      2026
    )
  )

  await waitFor(() =>
    expect(getSectionInput()).toHaveValue('001')
  )

  expect(getSectionInput()).toHaveAttribute('readonly')
})

it('submits a create payload with the auto-filled dates', async () => {
  const user = userEvent.setup()
  const { onSubmit } = renderModal()

  await user.selectOptions(getTermSelect(), 'Winter Term 1')
  await user.type(getYearInput(), '2026')
  await user.click(getSectionInput())

  await waitFor(() =>
    expect(getStartDateInput()).toHaveValue('2026-09-08')
  )

  await user.click(
    screen.getByRole('button', {
      name: /create offering/i,
    })
  )

  expect(onSubmit).toHaveBeenCalledWith({
    course_id: 1,
    term: 'Winter Term 1',
    year: 2026,
    start_date: '2026-09-08',
    end_date: '2026-12-04',
  })
})

it('waits for a pending year lookup before submitting, instead of saving blank or stale dates', async () => {
  const user = userEvent.setup()
  const request = deferred()

  fetchTermTemplates.mockReturnValueOnce(request.promise)

  const { onSubmit } = renderModal()

  await user.selectOptions(getTermSelect(), 'Winter Term 1')
  await user.type(getYearInput(), '2026')

  // Clicking Create blurs Year — kicking off the lookup — and submits in
  // the same interaction, before fetchTermTemplates has resolved.
  await user.click(
    screen.getByRole('button', {
      name: /create offering/i,
    })
  )

  expect(fetchTermTemplates).toHaveBeenCalledWith(2026)
  expect(onSubmit).not.toHaveBeenCalled()

  request.resolve({ data: TEMPLATES_2026 })

  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith({
      course_id: 1,
      term: 'Winter Term 1',
      year: 2026,
      start_date: '2026-09-08',
      end_date: '2026-12-04',
    })
  )
})

it('submits the combined "Summer Term 1 + 2" option using its full backend term string', async () => {
  const user = userEvent.setup()
  const { onSubmit } = renderModal()

  await user.selectOptions(
    getTermSelect(),
    'Summer Term 1 and Summer Term 2'
  )

  await user.type(getYearInput(), '2026')
  await user.click(getSectionInput())

  await waitFor(() =>
    expect(getStartDateInput()).toHaveValue('2026-05-01')
  )

  await user.click(
    screen.getByRole('button', {
      name: /create offering/i,
    })
  )

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({
      term: 'Summer Term 1 and Summer Term 2',
    })
  )
})

it('does not overwrite an existing offering\'s recorded dates on load, even once templates arrive', async () => {
  renderModal({ offering })

  await waitFor(() =>
    expect(fetchTermTemplates).toHaveBeenCalledWith(2026)
  )

  expect(getStartDateInput()).toHaveValue('2026-09-01')
  expect(getEndDateInput()).toHaveValue('2026-12-15')
})

it('applies template dates once the instructor explicitly changes the term while editing', async () => {
  const user = userEvent.setup()

  renderModal({ offering })

  await waitFor(() =>
    expect(fetchTermTemplates).toHaveBeenCalledWith(2026)
  )

  await user.selectOptions(
    getTermSelect(),
    'Summer Term 1'
  )

  expect(getStartDateInput()).toHaveValue('2026-05-01')
  expect(getEndDateInput()).toHaveValue('2026-06-30')
})

it('re-applies canonical dates when only the year is changed while editing, without touching the term', async () => {
  const user = userEvent.setup()

  fetchTermTemplates.mockReset()

  fetchTermTemplates
    .mockResolvedValueOnce({ data: TEMPLATES_2026 })
    .mockResolvedValueOnce({ data: TEMPLATES_2027 })

  renderModal({ offering })

  await waitFor(() =>
    expect(fetchTermTemplates).toHaveBeenNthCalledWith(
      1,
      2026
    )
  )

  expect(getStartDateInput()).toHaveValue('2026-09-01')

  const yearInput = getYearInput()

  await user.clear(yearInput)
  await user.type(yearInput, '2027')
  fireEvent.blur(yearInput)

  await waitFor(() =>
    expect(fetchTermTemplates).toHaveBeenNthCalledWith(
      2,
      2027
    )
  )

  await waitFor(() =>
    expect(getStartDateInput()).toHaveValue('2027-09-07')
  )

  expect(getEndDateInput()).toHaveValue('2027-12-03')
})

it('shows a non-canonical stored term (legacy/seed data) instead of silently replacing it', () => {
  renderModal({
    offering: {
      ...offering,
      term: 'Fall',
    },
  })

  expect(getTermSelect()).toHaveValue('Fall')

  expect(
    screen.getByText('Fall (as recorded)')
  ).toBeInTheDocument()
})

it('submits an update payload when editing', async () => {
  const user = userEvent.setup()
  const { onSubmit } = renderModal({ offering })

  const sectionInput = getSectionInput()

  await user.clear(sectionInput)
  await user.type(sectionInput, '003')

  await user.click(
    screen.getByRole('button', {
      name: /save offering/i,
    })
  )

  expect(onSubmit).toHaveBeenCalledWith({
    course_id: 1,
    term: 'Winter Term 1',
    year: 2026,
    section: '003',
    start_date: '2026-09-01',
    end_date: '2026-12-15',
  })
})

it('disables the submit button until a term is selected', async () => {
  const user = userEvent.setup()

  renderModal()

  const submitButton = screen.getByRole(
    'button',
    { name: /create offering/i }
  )

  expect(submitButton).toBeDisabled()

  await user.selectOptions(
    getTermSelect(),
    'Winter Term 1'
  )

  expect(submitButton).not.toBeDisabled()
})

it('shows a backend error message when provided', () => {
  renderModal({
    error:
      'A course offering with this section, term, and year already exists.',
  })

  expect(
    screen.getByText(
      'A course offering with this section, term, and year already exists.'
    )
  ).toBeInTheDocument()
})

it('disables the form and shows Saving... while saving', () => {
  renderModal({ saving: true })

  expect(
    screen.getByRole('button', {
      name: 'Saving...',
    })
  ).toBeInTheDocument()

  expect(
    screen.getByRole('button', {
      name: 'Cancel',
    })
  ).toBeDisabled()
})

it('calls onClose when Cancel is clicked', async () => {
  const user = userEvent.setup()
  const { onClose } = renderModal()

  await user.click(
    screen.getByRole('button', {
      name: 'Cancel',
    })
  )

  expect(onClose).toHaveBeenCalledOnce()
})
