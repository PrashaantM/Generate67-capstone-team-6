import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import { it, expect } from 'vitest'

import SiteFooter from '../components/common/SiteFooter'

const TEAM_ORDER = [
  'Prashaant Mudgala',
  'Gabriel Sofekun',
  'Kohei Sawabe',
  'Khushi Lakshmi Kishan',
  'Thanmay Gopal',
  'Ishaan Singh Yadav',
]

it('shows the licence and source links', () => {
  render(<SiteFooter />)

  expect(screen.getByText('© 2026 Capstone Team 6')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'MIT License' })).toHaveAttribute(
    'href',
    'https://github.com/UBCO-COSC499-S2026/capstone-team-6/blob/main/LICENSE',
  )
  expect(screen.getByRole('link', { name: 'Source' })).toHaveAttribute(
    'href',
    'https://github.com/UBCO-COSC499-S2026/capstone-team-6',
  )
})

it('lists every team member in the agreed order', () => {
  render(<SiteFooter />)

  const footer = screen.getByRole('contentinfo')
  const names = within(footer)
    .getAllByRole('link')
    .map((link) => link.textContent)
    .filter((text) => TEAM_ORDER.includes(text))

  expect(names).toEqual(TEAM_ORDER)
})

it('splits the names into two rows of three under the label', () => {
  render(<SiteFooter />)

  expect(screen.getByText('Developed by')).toBeInTheDocument()

  const rows = TEAM_ORDER.map((name) =>
    screen.getByRole('link', { name }).parentElement,
  )
  expect(rows[0]).toBe(rows[1])
  expect(rows[1]).toBe(rows[2])
  expect(rows[3]).toBe(rows[4])
  expect(rows[4]).toBe(rows[5])
  expect(rows[0]).not.toBe(rows[3])
})

it('links each name to their GitHub profile in a new tab', () => {
  render(<SiteFooter />)

  expect(screen.getByRole('link', { name: 'Kohei Sawabe' })).toHaveAttribute(
    'href',
    'https://github.com/kohei-swb',
  )
  expect(screen.getByRole('link', { name: 'Gabriel Sofekun' })).toHaveAttribute(
    'href',
    'https://github.com/natsofek',
  )

  for (const name of TEAM_ORDER) {
    const link = screen.getByRole('link', { name })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
  }
})
