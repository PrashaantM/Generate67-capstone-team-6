import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import CsvValidationSummary from '../components/common/CsvValidationSummary'

describe('CsvValidationSummary', () => {
  it('renders nothing when there are no checks', () => {
    const { container } = render(<CsvValidationSummary checks={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders an ok check with a checkmark', () => {
    render(<CsvValidationSummary checks={[{ ok: true, message: 'All required columns are present.' }]} />)
    expect(screen.getByText(/✓ All required columns are present\./)).toBeInTheDocument()
  })

  it('renders a failing check with a warning icon', () => {
    render(<CsvValidationSummary checks={[{ ok: false, message: 'Missing required column(s): email.' }]} />)
    expect(screen.getByText(/⚠ Missing required column\(s\): email\./)).toBeInTheDocument()
  })

  it('renders an explicit error status distinctly from a warning', () => {
    render(<CsvValidationSummary checks={[{ status: 'error', message: 'CSV file is empty.' }]} />)
    expect(screen.getByText(/✕ CSV file is empty\./)).toBeInTheDocument()
  })
})
