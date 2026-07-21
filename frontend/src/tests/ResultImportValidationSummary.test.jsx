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
      rows_rejected: 1,
      warning_count: 0,
      error_count: 1,
      issues: [
        {
          severity: 'error',
          code: 'validation_failed',
          message: 'CSV missing required columns: variant_label',
        },
      ],
    })

    expect(checks[0]).toEqual({
      status: 'error',
      message: 'Accepted 0 of 10 student row(s).',
    })
    expect(checks[1].status).toBe('error')
  })
})
