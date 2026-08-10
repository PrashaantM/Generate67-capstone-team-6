import React from 'react'
import { render, screen } from '@testing-library/react'
import { it, expect } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import LegalNoticePage from '../pages/LegalNoticePage'

it('renders the public legal notice without requiring login', () => {
  render(
    <MemoryRouter>
      <LegalNoticePage />
    </MemoryRouter>,
  )

  expect(screen.getByRole('heading', { name: 'Legal notice' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Software license' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Using this app' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Privacy and student data' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '← Back to sign in' })).toHaveAttribute('href', '/login')
  expect(screen.queryByText(/Part A/i)).not.toBeInTheDocument()
})
