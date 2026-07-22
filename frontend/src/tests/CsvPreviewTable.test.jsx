import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import CsvPreviewTable from '../components/common/CsvPreviewTable'

const HEADERS = ['student_number', 'email']
const ROWS = [
  { student_number: '12345678', email: 'ada@example.com' },
  { student_number: '123', email: 'not-an-email' },
]

describe('CsvPreviewTable', () => {
  it('renders headers and row values without row metadata', () => {
    render(<CsvPreviewTable headers={HEADERS} rows={ROWS} totalRowCount={2} />)

    expect(screen.getByRole('columnheader', { name: 'student_number' })).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Issues' })).not.toBeInTheDocument()
  })

  it('reports the total and preview count in the footer', () => {
    render(<CsvPreviewTable headers={HEADERS} rows={ROWS} totalRowCount={2} maxRows={1} />)

    expect(screen.getByText(/2 rows detected · showing first 1/)).toBeInTheDocument()
  })

  it('marks invalid rows with a row number and explanation when rowMeta is provided', () => {
    const rowMeta = [
      { rowNumber: 2, errors: [] },
      { rowNumber: 3, errors: ['Invalid email address'] },
    ]
    render(<CsvPreviewTable headers={HEADERS} rows={ROWS} totalRowCount={2} rowMeta={rowMeta} />)

    expect(screen.getByRole('columnheader', { name: 'Row' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Issues' })).toBeInTheDocument()
    expect(screen.getByText('Invalid email address')).toBeInTheDocument()
    expect(screen.getByText(/1 invalid/)).toBeInTheDocument()
  })

  it('does not highlight header cells by default', () => {
    render(<CsvPreviewTable headers={HEADERS} rows={ROWS} totalRowCount={2} />)

    expect(screen.getByRole('columnheader', { name: 'student_number' }).className).toBe('')
  })

  it('highlights every header cell when headerHasError is true', () => {
    render(<CsvPreviewTable headers={HEADERS} rows={ROWS} totalRowCount={2} headerHasError />)

    expect(screen.getByRole('columnheader', { name: 'student_number' }).className).toMatch(/invalidHeaderCell/)
    expect(screen.getByRole('columnheader', { name: 'email' }).className).toMatch(/invalidHeaderCell/)
  })
})
