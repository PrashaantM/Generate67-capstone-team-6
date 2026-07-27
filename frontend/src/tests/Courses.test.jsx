import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import Courses from '../pages/Courses'
import CourseDetail from '../pages/CourseDetail'
import {
  archiveCourse,
  archiveCourseOffering,
  createCourse,
  fetchCourse,
  fetchCourses,
  fetchCourseOfferings,
  unarchiveCourse,
  updateCourse,
} from '../api/courses'

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
  createCourse: vi.fn(),
  updateCourse: vi.fn(),
  archiveCourse: vi.fn(),
  unarchiveCourse: vi.fn(),
  archiveCourseOffering: vi.fn(),
  createCourseOffering: vi.fn(),
  unarchiveCourseOffering: vi.fn(),
  updateCourseOffering: vi.fn(),
  fetchCourseMembers: vi.fn(() => Promise.resolve({ data: [] })),
  addCourseMember: vi.fn(),
  removeCourseMember: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { user_id: 1, email: 'instructor@example.com' } }),
}))

vi.mock('../api/roster', () => ({
  fetchRoster: vi.fn(() => Promise.resolve([])),
  removeRosterStudent: vi.fn(),
  updateRosterStudent: vi.fn(),
}))

vi.mock('../api/question_bank', () => ({
  fetchOfferingBanks: vi.fn(() => Promise.resolve([])),
  updateBankStatus: vi.fn(),
}))

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchExams: vi.fn(() => Promise.resolve({ data: [] })),
    createBlankExam: vi.fn(),
  }
})

const courses = [
  {
    course_id: 1,
    created_by_user_id: 1,
    course_code: 'COSC499',
    course_name: 'Capstone Project',
    course_description: 'ExamForge course',
    status: 'active',
  },
  {
    course_id: 2,
    created_by_user_id: 1,
    course_code: 'COSC310',
    course_name: 'Software Engineering',
    course_description: null,
    status: 'archived',
  },
]

function renderCourses() {
  return render(
    <MemoryRouter>
      <Courses />
    </MemoryRouter>
  )
}

async function openCardMenu(user, courseName) {
  await user.click(screen.getByRole('button', { name: `Actions for ${courseName}` }))
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchCourses.mockResolvedValue({ data: courses })
  fetchCourseOfferings.mockResolvedValue({ data: [] })
})

it('loads active courses and reveals archived courses on expand', async () => {
  const user = userEvent.setup()
  renderCourses()

  expect(await screen.findByText('COSC499')).toBeInTheDocument()
  expect(screen.getByText('Capstone Project')).toBeInTheDocument()
  expect(screen.queryByText('COSC310')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: /archived courses/i }))

  expect(await screen.findByText('COSC310')).toBeInTheDocument()
  expect(screen.getByText('Software Engineering')).toBeInTheDocument()
})

it('does not show a description on active course cards', async () => {
  renderCourses()

  await screen.findByText('COSC499')

  expect(screen.queryByText('ExamForge course')).not.toBeInTheDocument()
})

it('shows the terms an archived course was active for instead of its description', async () => {
  const user = userEvent.setup()
  fetchCourseOfferings.mockImplementation((courseId) =>
    courseId === 2
      ? Promise.resolve({
          data: [
            { offering_id: 1, term: 'Winter Term 1', year: 2024, section: '001' },
            { offering_id: 2, term: 'Fall Term 2', year: 2025, section: '002' },
          ],
        })
      : Promise.resolve({ data: [] })
  )

  renderCourses()

  await screen.findByText('COSC499')
  await user.click(screen.getByRole('button', { name: /archived courses/i }))

  expect(await screen.findByText('Active: Fall Term 2 2025, Winter Term 1 2024')).toBeInTheDocument()
})

it('creates a course from the modal', async () => {
  const user = userEvent.setup()
  createCourse.mockResolvedValue({ data: courses[0] })

  renderCourses()

  await user.click(await screen.findByRole('button', { name: /\+ create course/i }))

  const dialog = screen.getByRole('heading', { name: 'Create Course' }).closest('div')

  await user.type(within(dialog).getByLabelText(/course code/i), 'COSC101')
  await user.type(within(dialog).getByLabelText(/course name/i), 'Intro CS')

  await user.click(within(dialog).getByRole('button', { name: /^create course$/i }))

  await waitFor(() => {
    expect(createCourse).toHaveBeenCalledWith({
      course_code: 'COSC101',
      course_name: 'Intro CS',
    })
  })

  expect(fetchCourses).toHaveBeenCalledTimes(2)
})

it('opens the Create Course modal automatically when arriving with openCreate navigation state', async () => {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/courses', state: { openCreate: true } }]}>
      <Courses />
    </MemoryRouter>
  )

  await screen.findByText('COSC499')

  expect(screen.getByRole('heading', { name: 'Create Course' })).toBeInTheDocument()
})

it('shows backend validation message when course creation fails', async () => {
  const user = userEvent.setup()
  createCourse.mockRejectedValue({
    response: {
      data: {
        detail: 'A course with this course code already exists.',
      },
    },
  })

  renderCourses()

  await user.click(await screen.findByRole('button', { name: /\+ create course/i }))

  const dialog = screen.getByRole('heading', { name: 'Create Course' }).closest('div')

  await user.type(within(dialog).getByLabelText(/course code/i), 'COSC499')
  await user.type(within(dialog).getByLabelText(/course name/i), 'Capstone Project')

  await user.click(within(dialog).getByRole('button', { name: /^create course$/i }))

  expect(await screen.findAllByText('A course with this course code already exists.')).toHaveLength(2)
})

it('shows fallback message when course creation fails without backend detail', async () => {
  const user = userEvent.setup()
  createCourse.mockRejectedValue(new Error('Network error'))

  renderCourses()

  await user.click(await screen.findByRole('button', { name: /\+ create course/i }))

  const dialog = screen.getByRole('heading', { name: 'Create Course' }).closest('div')

  await user.type(within(dialog).getByLabelText(/course code/i), 'COSC101')
  await user.type(within(dialog).getByLabelText(/course name/i), 'Intro CS')

  await user.click(within(dialog).getByRole('button', { name: /^create course$/i }))

  expect(await screen.findAllByText('Failed to create course.')).toHaveLength(2)
})

it('edits an active course', async () => {
  const user = userEvent.setup()
  updateCourse.mockResolvedValue({ data: courses[0] })

  renderCourses()

  await screen.findByText('COSC499')
  await openCardMenu(user, 'Capstone Project')
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }))

  const nameInput = screen.getByLabelText(/course name/i)
  await user.clear(nameInput)
  await user.type(nameInput, 'Updated Capstone')

  await user.click(screen.getByRole('button', { name: /save course/i }))

  await waitFor(() => {
    expect(updateCourse).toHaveBeenCalledWith(1, {
      course_code: 'COSC499',
      course_name: 'Updated Capstone',
    })
  })
})

it('shows backend validation message when course update fails', async () => {
  const user = userEvent.setup()
  updateCourse.mockRejectedValue({
    response: {
      data: {
        detail: 'A course with this course code already exists.',
      },
    },
  })

  renderCourses()

  await screen.findByText('COSC499')
  await openCardMenu(user, 'Capstone Project')
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }))

  const codeInput = screen.getByLabelText(/course code/i)
  await user.clear(codeInput)
  await user.type(codeInput, 'COSC310')

  await user.click(screen.getByRole('button', { name: /save course/i }))

  expect(await screen.findAllByText('A course with this course code already exists.')).toHaveLength(2)
})

it('shows fallback message when course update fails without backend detail', async () => {
  const user = userEvent.setup()
  updateCourse.mockRejectedValue(new Error('Network error'))

  renderCourses()

  await screen.findByText('COSC499')
  await openCardMenu(user, 'Capstone Project')
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }))

  const nameInput = screen.getByLabelText(/course name/i)
  await user.clear(nameInput)
  await user.type(nameInput, 'Updated Capstone')

  await user.click(screen.getByRole('button', { name: /save course/i }))

  expect(await screen.findAllByText('Failed to update course.')).toHaveLength(2)
})

it('archives an active course', async () => {
  const user = userEvent.setup()
  archiveCourse.mockResolvedValue({ data: { ...courses[0], status: 'archived' } })

  renderCourses()

  await screen.findByText('COSC499')
  await openCardMenu(user, 'Capstone Project')
  await user.click(screen.getByRole('menuitem', { name: 'Archive' }))

  await waitFor(() => {
    expect(archiveCourse).toHaveBeenCalledWith(1)
  })
})

it('unarchives an archived course', async () => {
  const user = userEvent.setup()
  unarchiveCourse.mockResolvedValue({ data: { ...courses[1], status: 'active' } })

  renderCourses()

  await screen.findByText('COSC499')
  await user.click(screen.getByRole('button', { name: /archived courses/i }))

  await screen.findByText('COSC310')
  await openCardMenu(user, 'Software Engineering')
  await user.click(screen.getByRole('menuitem', { name: 'Unarchive' }))

  await waitFor(() => {
    expect(unarchiveCourse).toHaveBeenCalledWith(2)
  })
})

it('loads a single course detail page', async () => {
  fetchCourse.mockResolvedValue({ data: courses[0] })
  fetchCourseOfferings.mockResolvedValue({ data: [] })

  render(
    <MemoryRouter initialEntries={['/courses/1']}>
      <Routes>
        <Route path="/courses/:courseId" element={<CourseDetail />} />
      </Routes>
    </MemoryRouter>
  )

  expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()
  expect(fetchCourse).toHaveBeenCalledWith('1')
  expect(fetchCourseOfferings).toHaveBeenCalledWith('1')
})

it('does not show an archive error inside the offering modal', async () => {
  const user = userEvent.setup()
  const offering = {
    offering_id: 1,
    course_id: 1,
    term: 'Winter Term 1',
    year: 2026,
    section: '001',
    start_date: null,
    end_date: null,
    status: 'active',
  }

  fetchCourse.mockResolvedValue({ data: courses[0] })
  fetchCourseOfferings.mockResolvedValue({ data: [offering] })
  archiveCourseOffering.mockRejectedValue({
    response: {
      data: {
        detail: 'Failed to archive this offering.',
      },
    },
  })

  render(
    <MemoryRouter initialEntries={['/courses/1']}>
      <Routes>
        <Route path="/courses/:courseId" element={<CourseDetail />} />
      </Routes>
    </MemoryRouter>
  )

  expect(await screen.findByRole('heading', { name: 'Capstone Project' })).toBeInTheDocument()

  await user.click(await screen.findByRole('button', { name: 'Offering actions' }))
  await user.click(screen.getByRole('menuitem', { name: 'Archive Offering' }))

  expect(await screen.findByText('Failed to archive this offering.')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: /add new offering/i }))

  const dialog = screen.getByRole('heading', { name: 'Create Course Offering' }).closest('div')

  expect(within(dialog).queryByText('Failed to archive this offering.')).not.toBeInTheDocument()
})
