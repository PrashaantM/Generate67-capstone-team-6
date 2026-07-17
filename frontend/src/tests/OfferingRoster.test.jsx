import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
})

describe('OfferingRoster breadcrumb', () => {
  it('shows Courses > Roster when no courseId is in the URL', async () => {
    renderPage('/offerings/5/roster')
    await screen.findByText('Ada')

    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
    expect(screen.getByText('Roster', { selector: 'span' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Fall 2026/ })).not.toBeInTheDocument()
  })

  it('shows Courses > Offering > Roster when courseId is in the URL', async () => {
    renderPage('/offerings/5/roster?courseId=1')
    await screen.findByText('Ada')

    expect(screen.getByRole('link', { name: 'Courses' })).toHaveAttribute('href', '/courses')
    expect(screen.getByRole('link', { name: 'Fall 2026 · Section A' })).toHaveAttribute(
      'href',
      '/courses/1?offering=5'
    )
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
    expect(screen.getByRole('button', { name: 'Add Student' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Upload CSV' })).toBeDisabled()
    expect(screen.getByLabelText('CSV file')).toBeDisabled()
  })

  it('disables add/import controls and blames the course when the course itself is archived', async () => {
    fetchCourse.mockResolvedValue({ data: { course_id: 1, status: 'archived' } })
    renderPage('/offerings/5/roster?courseId=1')
    await screen.findByText('Ada')

    expect(await screen.findByText('Archived course cannot be edited')).toBeInTheDocument()
    expect(
      screen.queryByText('Archived course offering cannot be edited')
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Student' })).toBeDisabled()
  })

  it('does not show the archived notice for an active offering', async () => {
    renderPage('/offerings/5/roster?courseId=1')
    await screen.findByText('Ada')

    expect(screen.queryByText('Archived course cannot be edited')).not.toBeInTheDocument()
    expect(
      screen.queryByText('Archived course offering cannot be edited')
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Student' })).not.toBeDisabled()
  })
})

describe('add student form', () => {
  it('validates required fields', async () => {
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByRole('button', { name: 'Add Student' }))

    expect(await screen.findAllByText('Required')).toHaveLength(4)
    expect(addRosterStudent).not.toHaveBeenCalled()
  })

  it('validates invalid email format', async () => {
    renderPage()
    await screen.findByText('Ada')

    fireEvent.change(screen.getByLabelText('Student Number'), {
      target: { value: '999' },
    })
    fireEvent.change(screen.getByLabelText('First Name'), {
      target: { value: 'Test' },
    })
    fireEvent.change(screen.getByLabelText('Last Name'), {
      target: { value: 'User' },
    })
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'not-an-email' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add Student' }))

    expect(await screen.findByText('Invalid email')).toBeInTheDocument()
    expect(addRosterStudent).not.toHaveBeenCalled()
  })

  it('adds a student and reloads roster', async () => {
    renderPage()
    await screen.findByText('Ada')

    fireEvent.change(screen.getByLabelText('Student Number'), {
      target: { value: '87654321' },
    })
    fireEvent.change(screen.getByLabelText('First Name'), {
      target: { value: 'Grace' },
    })
    fireEvent.change(screen.getByLabelText('Last Name'), {
      target: { value: 'Hopper' },
    })
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'grace@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add Student' }))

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
  })

  it('shows duplicate roster error from api', async () => {
    addRosterStudent.mockRejectedValueOnce({
      response: { data: { detail: 'Student is already on this roster.' } },
    })
    renderPage()
    await screen.findByText('Ada')

    fireEvent.change(screen.getByLabelText('Student Number'), {
      target: { value: '87654321' },
    })
    fireEvent.change(screen.getByLabelText('First Name'), {
      target: { value: 'Grace' },
    })
    fireEvent.change(screen.getByLabelText('Last Name'), {
      target: { value: 'Hopper' },
    })
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'grace@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add Student' }))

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

    fireEvent.change(screen.getByLabelText('Student Number'), {
      target: { value: '87654321' },
    })
    fireEvent.change(screen.getByLabelText('First Name'), {
      target: { value: 'Grace' },
    })
    fireEvent.change(screen.getByLabelText('Last Name'), {
      target: { value: 'Hopper' },
    })
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'grace@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add Student' }))

    expect(await screen.findByText('Server error')).toBeInTheDocument()
  })
})

describe('remove student', () => {
  it('removes a student from the roster', async () => {
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    await waitFor(() => {
      expect(removeRosterStudent).toHaveBeenCalledWith('5', 42)
    })

    expect(fetchRoster).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('Student removed from roster.')).toBeInTheDocument()
  })

  it('shows remove error from api', async () => {
    removeRosterStudent.mockRejectedValueOnce({
      response: { data: { detail: 'Cannot remove student' } },
    })
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(await screen.findByText('Cannot remove student')).toBeInTheDocument()
  })
})

describe('csv import', () => {
  it('requires a file before upload', async () => {
    renderPage()
    await screen.findByText('Ada')

    fireEvent.click(screen.getByRole('button', { name: 'Upload CSV' }))

    expect(await screen.findByText('Choose a CSV file first.')).toBeInTheDocument()
    expect(importRosterCsv).not.toHaveBeenCalled()
  })

  it('imports csv successfully and reloads roster', async () => {
    renderPage()
    await screen.findByText('Ada')

    const file = new File(
      ['student_number,first_name,last_name,email\n1,A,B,c@example.com'],
      'roster.csv',
      { type: 'text/csv' }
    )
    fireEvent.change(screen.getByLabelText('CSV file'), {
      target: { files: [file] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Upload CSV' }))

    await waitFor(() => {
      expect(importRosterCsv).toHaveBeenCalledWith('5', file)
    })

    expect(fetchRoster).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('Imported 2 student(s) from CSV.')).toBeInTheDocument()
  })

  it('shows single csv validation error with row number', async () => {
    importRosterCsv.mockRejectedValueOnce({
      response: {
        data: {
          detail: {
            added: 0,
            errors: [{ row: 3, message: 'Invalid email address' }],
          },
        },
      },
    })

    renderPage()
    await screen.findByText('Ada')

    const file = new File(['bad'], 'roster.csv', { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText('CSV file'), {
      target: { files: [file] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Upload CSV' }))

    expect(await screen.findByText(/Row 3: Invalid email address/)).toBeInTheDocument()
  })

  it('shows multiple csv validation errors', async () => {
    importRosterCsv.mockRejectedValueOnce({
      response: {
        data: {
          detail: {
            added: 0,
            errors: [
              { row: 2, message: 'Missing first_name' },
              { row: 4, message: 'Duplicate student_number in CSV file' },
            ],
          },
        },
      },
    })

    renderPage()
    await screen.findByText('Ada')

    const file = new File(['bad'], 'roster.csv', { type: 'text/csv' })
    fireEvent.change(screen.getByLabelText('CSV file'), {
      target: { files: [file] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Upload CSV' }))

    expect(await screen.findByText(/Row 2: Missing first_name/)).toBeInTheDocument()
    expect(screen.getByText(/Row 4: Duplicate student_number in CSV file/)).toBeInTheDocument()
  })
})
