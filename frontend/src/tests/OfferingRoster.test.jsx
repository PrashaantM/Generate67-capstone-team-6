import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addRosterStudent,
  fetchRoster,
  importRosterCsv,
  removeRosterStudent,
} from '../api/roster'
import { fetchCourse, fetchCourseOfferings } from '../api/courses'
import OfferingRoster from '../pages/OfferingRoster'

vi.mock('../api/roster', () => ({
  fetchRoster: vi.fn(),
  addRosterStudent: vi.fn(),
  removeRosterStudent: vi.fn(),
  importRosterCsv: vi.fn(),
}))

vi.mock('../api/courses', () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

const ROSTER_ROW = {
  offering_roster_id: 1,
  offering_id: 5,
  student_id: 42,
  student_number: '12345678',
  first_name: 'Ada',
  last_name: 'Lovelace',
  email: 'ada@example.com',
  enrolled_at: '2026-06-01T00:00:00Z',
}

function renderPage(path = '/offerings/5/roster') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/offerings/:offeringId/roster" element={<OfferingRoster />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchRoster.mockResolvedValue([ROSTER_ROW])
  addRosterStudent.mockResolvedValue(ROSTER_ROW)
  removeRosterStudent.mockResolvedValue(undefined)
  importRosterCsv.mockResolvedValue({ added: 2, errors: [] })
  fetchCourse.mockResolvedValue({ data: { course_id: 1, status: 'active' } })
  fetchCourseOfferings.mockResolvedValue({
    data: [{ offering_id: 5, term: 'Fall', year: 2026, section: 'A', status: 'active' }],
  })
  vi.stubGlobal('confirm', vi.fn(() => true))
})

describe('OfferingRoster breadcrumb', () => {
  it('shows Courses > Roster when no courseId is in the URL', async () => {
    renderPage('/offerings/5/roster')
    await screen.findByText('Ada')

    expect(screen.getByRole('link', { name: 'Courses' })).toBeInTheDocument()
    expect(screen.getByText('Roster', { selector: 'span' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Fall 2026/ })).not.toBeInTheDocument()
  })

  it('shows Courses > Offering > Roster when courseId is in the URL', async () => {
    renderPage('/offerings/5/roster?courseId=1')
    await screen.findByText('Ada')

    expect(screen.getByRole('link', { name: 'Courses' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fall 2026 · Section A' })).toBeInTheDocument()
    expect(screen.getByText('Roster', { selector: 'span' })).toBeInTheDocument()
  })
})

describe('OfferingRoster page', () => {
  it('renders page title and offering id', async () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Student Roster' })).toBeInTheDocument()
    expect(screen.getByText('Offering #5')).toBeInTheDocument()
    await screen.findByText('Ada')
  })

  it('shows loading state before roster loads', () => {
    fetchRoster.mockImplementation(() => new Promise(() => {}))
    renderPage()
    expect(screen.getByText('Loading roster…')).toBeInTheDocument()
  })

  it('renders table headers and roster rows', async () => {
    renderPage()
    expect(await screen.findByRole('columnheader', { name: 'Student #' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'First Name' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Last Name' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Email' })).toBeInTheDocument()
    expect(screen.getByText('12345678')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
  })

  it('refetches anonymized data and removes direct PII columns from the DOM', async () => {
    const user = userEvent.setup()
    const anonymizedRow = {
      ...ROSTER_ROW,
      student_number: null,
      first_name: null,
      last_name: null,
      email: null,
      anonymous_id: 'STU-0123456789ABCDEF01234567',
    }
    fetchRoster
      .mockResolvedValueOnce([ROSTER_ROW])
      .mockResolvedValueOnce([anonymizedRow])

    renderPage()
    await screen.findByText('Ada')
    expect(fetchRoster).toHaveBeenCalledWith('5', { anonymize: false })

    await user.click(screen.getByLabelText(/use anonymized ids/i))

    await waitFor(() => {
      expect(fetchRoster).toHaveBeenCalledWith('5', { anonymize: true })
    })

    expect(await screen.findByText('STU-0123456789ABCDEF01234567')).toBeInTheDocument()
    expect(screen.queryByText('Ada')).not.toBeInTheDocument()
    expect(screen.queryByText('12345678')).not.toBeInTheDocument()
    expect(screen.queryByText('ada@example.com')).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Student #' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'First Name' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Last Name' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Email' })).not.toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Anonymous ID' })).toBeInTheDocument()
  })

  it('shows empty state when roster is empty', async () => {
    fetchRoster.mockResolvedValueOnce([])
    renderPage()
    expect(await screen.findByText('No students on this roster yet.')).toBeInTheDocument()
  })

  it('shows load error when fetch fails', async () => {
    fetchRoster.mockRejectedValueOnce({
      response: { data: { detail: 'Offering not found' } },
    })
    renderPage()
    expect(await screen.findByText('Offering not found')).toBeInTheDocument()
  })

  it('shows generic load error when detail is missing', async () => {
    fetchRoster.mockRejectedValueOnce(new Error('network'))
    renderPage()
    expect(await screen.findByText('Failed to load roster')).toBeInTheDocument()
  })

  it('shows forbidden load error from api', async () => {
    fetchRoster.mockRejectedValueOnce({
      response: { data: { detail: 'Not authorized to manage this roster' } },
    })
    renderPage()
    expect(
      await screen.findByText('Not authorized to manage this roster')
    ).toBeInTheDocument()
  })
})

describe('archived course', () => {
  it('disables add/import controls and blames the offering when only the offering is archived', async () => {
    fetchCourseOfferings.mockResolvedValue({
      data: [{ offering_id: 5, term: 'Fall', year: 2026, status: 'archived' }],
    })
    renderPage('/offerings/5/roster?courseId=1')
    await screen.findByText('Ada')

    expect(
      await screen.findByText('Archived course offering cannot be edited')
    ).toBeInTheDocument()
    expect(screen.queryByText('Archived course cannot be edited')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a Student' })).toBeDisabled()
    expect(screen.getByLabelText('Student roster CSV file')).toBeDisabled()
  })

  it('disables add/import controls and blames the course when the course itself is archived', async () => {
    fetchCourse.mockResolvedValue({ data: { course_id: 1, status: 'archived' } })
    renderPage('/offerings/5/roster?courseId=1')
    await screen.findByText('Ada')

    expect(await screen.findByText('Archived course cannot be edited')).toBeInTheDocument()
    expect(
      screen.queryByText('Archived course offering cannot be edited')
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a Student' })).toBeDisabled()
  })

  it('does not show the archived notice for an active offering', async () => {
    renderPage('/offerings/5/roster?courseId=1')
    await screen.findByText('Ada')

    expect(screen.queryByText('Archived course cannot be edited')).not.toBeInTheDocument()
    expect(
      screen.queryByText('Archived course offering cannot be edited')
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a Student' })).not.toBeDisabled()
  })
})

describe('add a student row', () => {
  it('is collapsed behind a toggle button until opened', async () => {
    renderPage()
    await screen.findByText('Ada')

    expect(screen.queryByLabelText('New student number')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))
    expect(screen.getByLabelText('New student number')).toBeInTheDocument()
  })

  it('does not render an Issues column for the add-a-student row', async () => {
    renderPage()
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    expect(screen.queryByText('Issues')).not.toBeInTheDocument()
  })

  it('surfaces validation issues under each field and blocks adding', async () => {
    renderPage()
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    fireEvent.change(screen.getByLabelText('New student number'), { target: { value: '999' } })
    fireEvent.change(screen.getByLabelText('New student email'), { target: { value: 'not-an-email' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    const numberError = await screen.findByText('student number must be an 8-digit number')
    const emailError = screen.getByText('Invalid email address')
    const firstNameError = screen.getByText('Missing required field: first name')

    // Each message renders next to its own input, not in a shared banner.
    expect(numberError.previousElementSibling).toBe(screen.getByLabelText('New student number'))
    expect(emailError.previousElementSibling).toBe(screen.getByLabelText('New student email'))
    expect(firstNameError.previousElementSibling).toBe(screen.getByLabelText('New student first name'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(addRosterStudent).not.toHaveBeenCalled()
  })

  it('clears a field error as soon as that field is corrected', async () => {
    renderPage()
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    fireEvent.change(screen.getByLabelText('New student number'), { target: { value: '999' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))
    await screen.findByText('student number must be an 8-digit number')

    fireEvent.change(screen.getByLabelText('New student number'), { target: { value: '87654321' } })

    expect(screen.queryByText('student number must be an 8-digit number')).not.toBeInTheDocument()
  })

  it('maps a field-level 422 response from the backend under the matching input', async () => {
    addRosterStudent.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          detail: [
            { loc: ['body', 'student_number'], msg: 'student_number must be an 8-digit number' },
          ],
        },
      },
    })
    renderPage()
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    fireEvent.change(screen.getByLabelText('New student number'), { target: { value: '87654321' } })
    fireEvent.change(screen.getByLabelText('New student first name'), { target: { value: 'Grace' } })
    fireEvent.change(screen.getByLabelText('New student last name'), { target: { value: 'Hopper' } })
    fireEvent.change(screen.getByLabelText('New student email'), { target: { value: 'grace@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    const serverError = await screen.findByText('student_number must be an 8-digit number')
    expect(serverError.previousElementSibling).toBe(screen.getByLabelText('New student number'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('adds a student and reloads roster, then collapses the row', async () => {
    renderPage()
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    fireEvent.change(screen.getByLabelText('New student number'), { target: { value: '87654321' } })
    fireEvent.change(screen.getByLabelText('New student first name'), { target: { value: 'Grace' } })
    fireEvent.change(screen.getByLabelText('New student last name'), { target: { value: 'Hopper' } })
    fireEvent.change(screen.getByLabelText('New student email'), { target: { value: 'grace@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    await waitFor(() => {
      expect(addRosterStudent).toHaveBeenCalledWith('5', {
        student_number: '87654321',
        first_name: 'Grace',
        last_name: 'Hopper',
        email: 'grace@example.com',
      })
    })

    expect(fetchRoster).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('Student added to roster.')).toBeInTheDocument()
    expect(screen.queryByLabelText('New student number')).not.toBeInTheDocument()
  })

  it('cancels without adding a student', async () => {
    renderPage()
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    fireEvent.change(screen.getByLabelText('New student first name'), { target: { value: 'Grace' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByLabelText('New student number')).not.toBeInTheDocument()
    expect(addRosterStudent).not.toHaveBeenCalled()
  })

  it('shows duplicate roster error from api', async () => {
    addRosterStudent.mockRejectedValueOnce({
      response: { data: { detail: 'Student is already on this roster.' } },
    })
    renderPage()
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    fireEvent.change(screen.getByLabelText('New student number'), { target: { value: '87654321' } })
    fireEvent.change(screen.getByLabelText('New student first name'), { target: { value: 'Grace' } })
    fireEvent.change(screen.getByLabelText('New student last name'), { target: { value: 'Hopper' } })
    fireEvent.change(screen.getByLabelText('New student email'), { target: { value: 'grace@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    expect(
      await screen.findByText('Student is already on this roster.')
    ).toBeInTheDocument()
  })

  it('shows generic add error from api', async () => {
    addRosterStudent.mockRejectedValueOnce({
      response: { data: { detail: 'Server error' } },
    })
    renderPage()
    await screen.findByText('Ada')
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    fireEvent.change(screen.getByLabelText('New student number'), { target: { value: '87654321' } })
    fireEvent.change(screen.getByLabelText('New student first name'), { target: { value: 'Grace' } })
    fireEvent.change(screen.getByLabelText('New student last name'), { target: { value: 'Hopper' } })
    fireEvent.change(screen.getByLabelText('New student email'), { target: { value: 'grace@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add a Student' }))

    expect(await screen.findByText('Server error')).toBeInTheDocument()
  })
})

describe('collapsible sections', () => {
  it('collapses and reopens the CSV import panel', async () => {
    renderPage()
    await screen.findByText('Ada')

    expect(screen.getByRole('button', { name: 'Import Students' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Import students CSV File/ }))
    expect(screen.queryByRole('button', { name: 'Import Students' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Import students CSV File/ }))
    expect(screen.getByRole('button', { name: 'Import Students' })).toBeInTheDocument()
  })

  it('collapses and reopens the roster table', async () => {
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByRole('button', { name: /Roster \(1\)/ }))
    expect(screen.queryByText('Ada')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Roster \(1\)/ }))
    expect(await screen.findByText('Ada')).toBeInTheDocument()
  })
})

describe('bulk select and remove', () => {
  const SECOND_ROW = {
    offering_roster_id: 2,
    offering_id: 5,
    student_id: 43,
    student_number: '87654321',
    first_name: 'Grace',
    last_name: 'Hopper',
    email: 'grace@example.com',
    enrolled_at: '2026-06-02T00:00:00Z',
  }

  it('shows no action bar until a row is selected', async () => {
    fetchRoster.mockResolvedValue([ROSTER_ROW, SECOND_ROW])
    renderPage()
    await screen.findByText('Ada')

    expect(screen.queryByText(/^\d+ selected$/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Select Ada Lovelace'))

    expect(await screen.findByText('1 selected')).toBeInTheDocument()
  })

  it('selects and deselects all students via the header checkbox', async () => {
    fetchRoster.mockResolvedValue([ROSTER_ROW, SECOND_ROW])
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByLabelText('Select all students'))
    expect(await screen.findByText('2 selected')).toBeInTheDocument()
    expect(screen.getByLabelText('Select Ada Lovelace')).toBeChecked()
    expect(screen.getByLabelText('Select Grace Hopper')).toBeChecked()

    fireEvent.click(screen.getByLabelText('Select all students'))
    expect(screen.queryByText(/^\d+ selected$/)).not.toBeInTheDocument()
  })

  it('uses singular confirmation text for one selected student', async () => {
    fetchRoster.mockResolvedValue([ROSTER_ROW, SECOND_ROW])
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByLabelText('Select Ada Lovelace'))
    await screen.findByText('1 selected')
    fireEvent.click(screen.getByRole('button', { name: 'Remove selected' }))

    expect(window.confirm).toHaveBeenCalledWith(
      'Are you sure you want to remove Ada Lovelace from the roster?'
    )
    await waitFor(() => expect(removeRosterStudent).toHaveBeenCalledWith('5', 42))
  })

  it('uses plural confirmation text and removes every selected student', async () => {
    fetchRoster.mockResolvedValue([ROSTER_ROW, SECOND_ROW])
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByLabelText('Select all students'))
    await screen.findByText('2 selected')
    fireEvent.click(screen.getByRole('button', { name: 'Remove selected' }))

    expect(window.confirm).toHaveBeenCalledWith(
      'Are you sure you want to remove 2 students from the roster? This action cannot be undone.'
    )
    await waitFor(() => {
      expect(removeRosterStudent).toHaveBeenCalledWith('5', 42)
      expect(removeRosterStudent).toHaveBeenCalledWith('5', 43)
    })
    expect(await screen.findByText('2 students removed from roster.')).toBeInTheDocument()
    expect(screen.queryByText(/^\d+ selected$/)).not.toBeInTheDocument()
  })

  it('reports a partial failure and clears the selection when only some removals succeed', async () => {
    fetchRoster.mockResolvedValue([ROSTER_ROW, SECOND_ROW])
    removeRosterStudent.mockImplementation((offeringIdArg, studentId) =>
      studentId === 42 ? Promise.resolve() : Promise.reject(new Error('Cannot remove student'))
    )
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByLabelText('Select all students'))
    await screen.findByText('2 selected')
    fireEvent.click(screen.getByRole('button', { name: 'Remove selected' }))

    await waitFor(() => {
      expect(removeRosterStudent).toHaveBeenCalledWith('5', 42)
      expect(removeRosterStudent).toHaveBeenCalledWith('5', 43)
    })

    expect(
      await screen.findByText('Removed 1 student(s). 1 could not be removed.')
    ).toBeInTheDocument()
    expect(screen.queryByText(/^\d+ selected$/)).not.toBeInTheDocument()
    expect(screen.queryByText('2 students removed from roster.')).not.toBeInTheDocument()
  })

  it('clears the selection without removing anyone', async () => {
    fetchRoster.mockResolvedValue([ROSTER_ROW, SECOND_ROW])
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByLabelText('Select all students'))
    await screen.findByText('2 selected')
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }))

    expect(screen.queryByText(/^\d+ selected$/)).not.toBeInTheDocument()
    expect(removeRosterStudent).not.toHaveBeenCalled()
  })
})

describe('csv import preview', () => {
  function selectRosterFile(content, filename = 'roster.csv') {
    const file = new File([content], filename, { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText('Student roster CSV file'), {
      target: { files: [file] },
    })
    return file
  }

  it('disables submission before a file is chosen', async () => {
    renderPage()
    await screen.findByText('Ada')

    expect(screen.getByRole('button', { name: 'Import Students' })).toBeDisabled()
    expect(importRosterCsv).not.toHaveBeenCalled()
  })

  it('shows a preview table with the parsed rows after a file is selected', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n55667788,Grace,Hopper,grace@example.com')

    expect(await screen.findByText('Grace')).toBeInTheDocument()
    expect(screen.getByText(/1 row.* detected/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 1 Student' })).not.toBeDisabled()
  })

  it('shows a ready message and emphasizes the import button when the csv has no errors', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n55667788,Grace,Hopper,grace@example.com')
    await screen.findByText('Grace')

    expect(
      await screen.findByText('✓ All 1 row is valid and ready to import!')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 1 Student' }).className).toMatch(/submitButtonEmphasized/)
  })

  it('does not show a ready message when the csv has blocking errors', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n123,Grace,Hopper,not-an-email')
    await screen.findByText(/student_number must be an 8-digit number/)

    expect(screen.queryByText(/is valid and ready to import/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 1 Student' }).className).not.toMatch(/submitButtonEmphasized/)
  })

  it('flags a row whose student_number already exists on the roster and blocks submission', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n12345678,Ada,Lovelace,ada@example.com')

    expect(await screen.findByText('Student is already on this roster')).toBeInTheDocument()
    expect(screen.queryByText(/is valid and ready to import/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 1 Student' })).toBeDisabled()
    expect(importRosterCsv).not.toHaveBeenCalled()
  })

  it('flags a row whose email already belongs to a different roster student', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n55667788,Grace,Hopper,ada@example.com')

    expect(await screen.findByText('Email already in use by a different student')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 1 Student' })).toBeDisabled()
  })

  it('marks invalid rows with a row number and explanation, and blocks submission', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n123,Grace,Hopper,not-an-email')

    expect(await screen.findByText(/student_number must be an 8-digit number/)).toBeInTheDocument()
    expect(screen.getByText(/Invalid email address/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import 1 Student' })).toBeDisabled()
    expect(importRosterCsv).not.toHaveBeenCalled()
  })

  it('blocks submission when the CSV has two identical headers, even after PapaParse auto-renames them', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email,email\n55667788,Grace,Hopper,grace@example.com,ignored@example.com')

    expect(await screen.findByRole('button', { name: 'Import 1 Student' })).toBeDisabled()
    expect(importRosterCsv).not.toHaveBeenCalled()
  })

  it('shows the duplicate header error where the ready message would go, and highlights the header row', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email,email\n55667788,Grace,Hopper,grace@example.com,ignored@example.com')

    const message = await screen.findByText(/Duplicate column header\(s\): email\./)
    expect(message).toHaveAttribute('role', 'alert')
    expect(screen.queryByText(/is valid and ready to import/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('columnheader')[1].className).toMatch(/invalidHeaderCell/)
  })

  it('shows the missing column error where the ready message would go, and highlights the header row', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name\n55667788,Grace,Hopper')

    const message = await screen.findByText(/Missing required column\(s\): email\./)
    expect(message).toHaveAttribute('role', 'alert')
    expect(screen.getByRole('button', { name: 'Import 1 Student' })).toBeDisabled()
    expect(screen.getAllByRole('columnheader')[0].className).toMatch(/invalidHeaderCell/)
  })

  it('lets a user remove the selected file without submitting', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n55667788,Grace,Hopper,grace@example.com')
    await screen.findByText('Grace')

    fireEvent.click(screen.getByRole('button', { name: 'Remove selected file' }))

    expect(screen.queryByText('Grace')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Students' })).toBeDisabled()
    expect(importRosterCsv).not.toHaveBeenCalled()
  })

  it('hides the add-a-student button while a CSV preview is showing', async () => {
    renderPage()
    await screen.findByText('Ada')

    expect(screen.getByRole('button', { name: 'Add a Student' })).toBeInTheDocument()

    selectRosterFile('student_number,first_name,last_name,email\n55667788,Grace,Hopper,grace@example.com')
    await screen.findByText('Grace')

    expect(screen.queryByRole('button', { name: 'Add a Student' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove selected file' }))

    expect(screen.getByRole('button', { name: 'Add a Student' })).toBeInTheDocument()
  })

  it('lets a user cancel the import without saving', async () => {
    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n55667788,Grace,Hopper,grace@example.com')
    await screen.findByText('Grace')

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Grace')).not.toBeInTheDocument()
    expect(importRosterCsv).not.toHaveBeenCalled()
  })

  it('imports a valid csv and reports created and rejected counts', async () => {
    renderPage()
    await screen.findByText('Ada')

    const file = selectRosterFile(
      'student_number,first_name,last_name,email\n' +
      '55667788,Grace,Hopper,grace@example.com\n' +
      '87654321,Ada,Lovelace,ada2@example.com'
    )
    await screen.findByText('Grace')

    fireEvent.click(screen.getByRole('button', { name: 'Import 2 Students' }))

    await waitFor(() => {
      expect(importRosterCsv).toHaveBeenCalledWith('5', file)
    })

    expect(fetchRoster).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('Imported 2 student(s), 0 rejected.')).toBeInTheDocument()
  })

  it('shows single csv validation error with row number from the backend', async () => {
    importRosterCsv.mockRejectedValueOnce({
      response: {
        data: {
          detail: {
            added: 0,
            errors: [{ row: 3, message: 'Student is already enrolled elsewhere' }],
          },
        },
      },
    })

    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n55667788,Grace,Hopper,grace@example.com')
    await screen.findByText('Grace')
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 Student' }))

    expect(await screen.findByText(/Row 3: Student is already enrolled elsewhere/)).toBeInTheDocument()
  })

  it('shows multiple csv validation errors from the backend', async () => {
    importRosterCsv.mockRejectedValueOnce({
      response: {
        data: {
          detail: {
            added: 0,
            errors: [
              { row: 2, message: 'Student is already enrolled elsewhere' },
              { row: 4, message: 'Student is already enrolled elsewhere' },
            ],
          },
        },
      },
    })

    renderPage()
    await screen.findByText('Ada')

    selectRosterFile('student_number,first_name,last_name,email\n55667788,Grace,Hopper,grace@example.com')
    await screen.findByText('Grace')
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 Student' }))

    expect(await screen.findAllByText(/Student is already enrolled elsewhere/)).toHaveLength(2)
  })
})
