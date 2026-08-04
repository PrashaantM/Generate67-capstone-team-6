import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useSearchParams } from 'react-router-dom'
import { expect, it } from 'vitest'

import CourseOfferingDetail from '../pages/CourseOfferingDetail'

function ConsolidatedCoursePage() {
  const [searchParams] = useSearchParams()
  return (
    <>
      <h1>Course page</h1>
      <p>Offering: {searchParams.get('offering')}</p>
    </>
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/courses/1/offerings/10']}>
      <Routes>
        <Route path="/courses/:courseId/offerings/:offeringId" element={<CourseOfferingDetail />} />
        <Route path="/courses/:courseId" element={<ConsolidatedCoursePage />} />
      </Routes>
    </MemoryRouter>
  )
}

it('redirects old offering-workspace links to the consolidated course page with the offering pre-selected', async () => {
  renderPage()

  expect(await screen.findByRole('heading', { name: 'Course page' })).toBeInTheDocument()
  expect(screen.getByText('Offering: 10')).toBeInTheDocument()
})
