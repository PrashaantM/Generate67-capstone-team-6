import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import { it, expect } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

import SiteFooter from '../components/common/SiteFooter'

// SiteFooter links to the in-app /legal route, so it needs a router context.
const renderFooter = () => render(<SiteFooter />, { wrapper: MemoryRouter })

const TEAM_ORDER = [
  'Prashaant Mudgala',
  'Gabriel Sofekun',
  'Kohei Sawabe',
  'Khushi Lakshmi Kishan',
  'Thanmay Gopal',
  'Ishaan Singh Yadav',
]

const TEAM_LINKEDIN = {
  'Prashaant Mudgala': 'https://www.linkedin.com/in/prashaantmudgala/',
  'Gabriel Sofekun': 'https://www.linkedin.com/in/gabrielsofekun/',
  'Kohei Sawabe': 'https://www.linkedin.com/in/koheisawabe/',
  'Khushi Lakshmi Kishan': 'https://www.linkedin.com/in/khushilakshmikishan/',
  'Thanmay Gopal': 'https://www.linkedin.com/in/thanmaygopal30/',
  'Ishaan Singh Yadav': 'https://www.linkedin.com/in/ishaan-singh-yadav-6b3009176/',
}

it('shows the licence and source links', () => {
  renderFooter()

  expect(screen.getByText('© 2026 Capstone Team 6')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'MIT License' })).toHaveAttribute(
    'href',
    'https://github.com/UBCO-COSC499-S2026/capstone-team-6/blob/dev/LICENSE',
  )
  expect(screen.getByRole('link', { name: 'Legal notice' })).toHaveAttribute('href', '/legal')
  expect(screen.getByRole('link', { name: 'Source' })).toHaveAttribute(
    'href',
    'https://github.com/UBCO-COSC499-S2026/capstone-team-6',
  )
})

it('lists every team member in the agreed order', () => {
  renderFooter()

  const footer = screen.getByRole('contentinfo')
  const names = within(footer)
    .getAllByRole('link')
    .map((link) => link.textContent)
    .filter((text) => TEAM_ORDER.includes(text))

  expect(names).toEqual(TEAM_ORDER)
})

it('splits the names into two rows of three under the label', () => {
  renderFooter()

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

it('links each name to their LinkedIn profile in a new tab', () => {
  renderFooter()

  for (const name of TEAM_ORDER) {
    const link = screen.getByRole('link', { name })
    expect(link).toHaveAttribute('href', TEAM_LINKEDIN[name])
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
    expect(link).toHaveAttribute('title', `${name} on LinkedIn`)
  }
})
