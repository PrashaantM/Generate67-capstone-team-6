import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import CourseOfferingDetail from '../pages/CourseOfferingDetail'
import {
  fetchCourse,
  fetchCourseOfferings,
} from '../api/courses'

vi.mock('../api/courses', () => ({
  fetchCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

const course = {
  course_id: 1,
  course_code: 'COSC499',
  course_name: 'Capstone Project',
  course_description: 'ExamForge course',
  status: 'active',
}

const offerings = [
  {
    offering_id: 10,
    course_id: 1,
    term: 'Winter Term 1',
    year: 2026,
    section: '001',
    start_date: '2026-09-01',
    end_date: '2026-12-15',
    status: 'active',
  },
]

function renderPage() {
  return render(
    <MemoryRouter
      initialEntries={['/courses/1/offerings/10']}
    >
      <Routes>
        <Route
          path="/courses/:courseId/offerings/:offeringId"
          element={<CourseOfferingDetail />}
        />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()

  fetchCourse.mockResolvedValue({
    data: course,
  })

  fetchCourseOfferings.mockResolvedValue({
    data: offerings,
  })
})

it('loads the selected course offering', async () => {
  renderPage()

  expect(
    await screen.findByRole('heading', {
      name: /winter term 1 2026/i,
    })
  ).toBeInTheDocument()

  expect(screen.getByText(/section 001/i)).toBeInTheDocument()

  expect(fetchCourse).toHaveBeenCalledWith('1')
  expect(fetchCourseOfferings).toHaveBeenCalledWith('1')
})

it('renders workspace navigation links', async () => {
  renderPage()

  await screen.findByText(/section 001/i)

  expect(
    screen.getByRole('link', { name: /student roster/i })
  ).toHaveAttribute(
    'href',
    '/offerings/10/roster?courseId=1'
  )

  expect(
    screen.getByRole('link', { name: /question banks/i })
  ).toHaveAttribute(
    'href',
    '/courses/1/banks?offeringId=10'
  )

  expect(
    screen.getByRole('link', { name: /exams/i })
  ).toHaveAttribute(
    'href',
    '/exams?courseId=1&offeringId=10'
  )

  expect(
    screen.getByRole('link', { name: /analytics/i })
  ).toHaveAttribute(
    'href',
    '/analysis?courseId=1&offeringId=10'
  )

  expect(
    screen.getByRole('link', { name: /results/i })
  ).toHaveAttribute(
    'href',
    '/results?courseId=1&offeringId=10'
  )
})

it('shows a back link to the parent course', async () => {
  renderPage()

  await screen.findByText(/section 001/i)

  expect(
    screen.getByRole('button', {
      name: /back to course/i,
    })
  ).toBeInTheDocument()
})