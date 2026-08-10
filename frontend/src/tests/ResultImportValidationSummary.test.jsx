import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ResultImportValidationSummary, {
  toChecks,
} from '../components/common/ResultImportValidationSummary'

describe('ResultImportValidationSummary', () => {
  it('renders accepted, rejected, and warning counts with issues', () => {
    render(
      <ResultImportValidationSummary
        summary={{
          rows_total: 3,
          rows_accepted: 2,
          rows_rejected: 1,
          warning_count: 1,
          error_count: 1,
          issues: [
            {
              row: 2,
              severity: 'warning',
              code: 'incomplete_scan',
              message: 'Row 2: Incomplete scan — q2 has no selected answer.',
            },
            {
              row: 3,
              severity: 'error',
              code: 'unrecognized_student',
              message: 'Row 3: Student 999 is not on this offering roster.',
            },
          ],
        }}
      />
    )

    expect(
      screen.getByRole('heading', { name: /import validation summary/i })
    ).toBeInTheDocument()
    expect(screen.getByText(/2 accepted · 1 rejected · 1 warning/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Incomplete scan — q2 has no selected answer/i)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Student 999 is not on this offering roster/i)
    ).toBeInTheDocument()
  })

  it('returns null when summary is missing', () => {
    const { container } = render(<ResultImportValidationSummary summary={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('maps summary rows into checklist checks', () => {
    const checks = toChecks({
      rows_total: 1,
      rows_accepted: 1,
      rows_rejected: 0,
      warning_count: 0,
      error_count: 0,
      issues: [],
    })

    expect(checks[0]).toEqual({
      status: 'ok',
      message: 'Accepted 1 of 1 student row(s).',
    })
  })

  it('does not mark zero accepted rows as a success check', () => {
    const checks = toChecks({
      rows_total: 10,
      rows_accepted: 0,
      rows_rejected: 10,
      warning_count: 0,
      error_count: 1,
      issues: [
        {
          row: 4,
          severity: 'error',
          code: 'unrecognized_student',
          message: 'Row 4: Student 999 is not on this offering roster.',
        },
      ],
    })

    expect(checks[0]).toEqual({
      status: 'error',
      message: 'Accepted 0 of 10 student row(s).',
    })
    expect(checks[1]).toEqual({
      status: 'error',
      message: 'Rejected 10 student row(s).',
    })
  })

  it('keeps accepted + rejected equal to parsed row total', () => {
    const summary = {
      rows_total: 10,
      rows_accepted: 0,
      rows_rejected: 10,
      warning_count: 0,
      error_count: 1,
      issues: [],
    }

    expect(summary.rows_accepted + summary.rows_rejected).toBe(summary.rows_total)

    render(<ResultImportValidationSummary summary={summary} />)
    expect(screen.getByText(/0 accepted · 10 rejected · 0 warning/i)).toBeInTheDocument()
    expect(screen.getByText(/Accepted 0 of 10 student row\(s\)\./i)).toBeInTheDocument()
    expect(screen.getByText(/Rejected 10 student row\(s\)\./i)).toBeInTheDocument()
  })

  it('shows file-level rejection without inventing student-row counts', () => {
    const summary = {
      rows_total: 0,
      rows_accepted: 0,
      rows_rejected: 0,
      warning_count: 0,
      error_count: 1,
      issues: [
        {
          severity: 'error',
          code: 'validation_failed',
          message: 'CSV missing required columns: variant_label',
        },
      ],
    }

    const checks = toChecks(summary)
    expect(checks[0]).toEqual({
      status: 'error',
      message: 'Upload rejected before any student rows were parsed.',
    })
    expect(checks[1].message).toMatch(/variant_label/i)

    render(<ResultImportValidationSummary summary={summary} />)
    expect(screen.getByText(/File rejected · 1 error\(s\) · 0 warning/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Upload rejected before any student rows were parsed/i)
    ).toBeInTheDocument()
  })
})
