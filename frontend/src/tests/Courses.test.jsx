// This file is created for implementing Question Bank UI
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchCourses, createCourse, fetchCourseOfferings } from '../api/courses'
import Courses from '../pages/Courses'

vi.mock('../api/courses', () => ({
  fetchCourses: vi.fn(),
  createCourse: vi.fn(),
  fetchCourseOfferings: vi.fn(),
}))

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/courses']}>
      <Routes>
        <Route path="/courses" element={<Courses />} />
        <Route path="/courses/:courseId/banks" element={<div>Question Banks Page</div>} />
        <Route path="/offerings/:offeringId/roster" element={<div>Offering Roster Page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => vi.clearAllMocks())

describe('Courses page', () => {
  it('renders course list after loading', async () => {
    fetchCourses.mockResolvedValue({ data: [{ course_id: 1, course_name: 'Intro to Computing', course_code: 'COSC 101' }] })
    renderPage()
    expect(await screen.findByText('COSC 101 — Intro to Computing')).toBeInTheDocument()
  })

  it('navigates to question banks page on button click', async () => {
    fetchCourses.mockResolvedValue({ data: [{ course_id: 1, course_name: 'Intro to Computing', course_code: 'COSC 101' }] })
    renderPage()
    await screen.findByText('COSC 101 — Intro to Computing')
    fireEvent.click(screen.getByRole('button', { name: 'Question Banks' }))
    expect(await screen.findByText('Question Banks Page')).toBeInTheDocument()
  })

  it('shows offerings and navigates to roster on Manage Roster click', async () => {
    fetchCourses.mockResolvedValue({ data: [{ course_id: 1, course_name: 'Intro to Computing', course_code: 'COSC 101' }] })
    fetchCourseOfferings.mockResolvedValue({ data: [{ offering_id: 5, term: 'Fall', year: 2026, section: '001' }] })
    renderPage()
    await screen.findByText('COSC 101 — Intro to Computing')
    fireEvent.click(screen.getByRole('button', { name: 'View Offerings' }))
    await screen.findByText('Fall 2026 001')
    fireEvent.click(screen.getByRole('button', { name: 'Manage Roster' }))
    expect(await screen.findByText('Offering Roster Page')).toBeInTheDocument()
  })

  it('creates a course and adds it to the list', async () => {
    fetchCourses.mockResolvedValue({ data: [] })
    createCourse.mockResolvedValue({ data: { course_id: 1, course_name: 'Data Structures', course_code: 'COSC 221' } })
    renderPage()
    await screen.findByText('No courses yet.')
    fireEvent.click(screen.getByRole('button', { name: '+ New Course' }))
    fireEvent.change(screen.getByPlaceholderText('Course Name'), { target: { value: 'Data Structures' } })
    fireEvent.change(screen.getByPlaceholderText('Course Code'), { target: { value: 'COSC 221' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText('COSC 221 — Data Structures')).toBeInTheDocument()
  })
})
