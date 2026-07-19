import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'

import StatusBadge from '../components/common/StatusBadge'
import styles from '../components/common/StatusBadge.module.css'

describe('StatusBadge', () => {
  it.each([
    ['draft', 'Draft', styles.draft],
    ['finalized', 'Finalized', styles.finalized],
    ['ongoing', 'Ongoing', styles.ongoing],
    ['completed', 'Completed', styles.completed],
    ['analytics_available', 'Analytics Available', styles.results],
    ['archived', 'Archived', styles.archived],
    ['active', 'Active', styles.finalized],
    ['failed', 'Failed', styles.failed],
  ])('renders the %s status with its own label and color', (status, label, className) => {
    render(<StatusBadge status={status} />)
    const badge = screen.getByText(label)
    expect(badge).toBeInTheDocument()
    expect(badge.className).toContain(className)
  })

  it('falls back to neutral styling for an unrecognized status, not Draft', () => {
    render(<StatusBadge status="pending_review" />)

    // Never silently mislabels an unknown status as Draft.
    expect(screen.queryByText('Draft')).not.toBeInTheDocument()

    const badge = screen.getByText('Pending Review')
    expect(badge.className).toContain(styles.unknown)
    expect(badge.className).not.toContain(styles.draft)
  })

  it('formats an unrecognized status into a readable label', () => {
    render(<StatusBadge status="needs-approval" />)
    expect(screen.getByText('Needs Approval')).toBeInTheDocument()
  })

  it('renders "Unknown" when status is missing entirely', () => {
    render(<StatusBadge status={undefined} />)
    expect(screen.getByText('Unknown')).toBeInTheDocument()
  })

  it('lets an explicit label override the computed one', () => {
    render(<StatusBadge status="draft" label="Custom Label" />)
    expect(screen.getByText('Custom Label')).toBeInTheDocument()
    expect(screen.queryByText('Draft')).not.toBeInTheDocument()
  })
})
