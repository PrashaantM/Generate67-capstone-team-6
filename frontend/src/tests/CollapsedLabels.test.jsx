import React from 'react'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import CollapsedLabels from '../components/questions/CollapsedLabels'

const LABELS = [
  { name: 'Algorithms' },
  { name: 'Sorting' },
  { name: 'Arrays' },
  { name: 'Linked Lists' },
  { name: 'Trees' },
]

describe('CollapsedLabels', () => {
  it('shows only the first two labels plus a "+N" overflow chip', () => {
    render(<CollapsedLabels labels={LABELS} />)

    expect(screen.getByText('Algorithms')).toBeInTheDocument()
    expect(screen.getByText('Sorting')).toBeInTheDocument()
    expect(screen.queryByText('Arrays')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+3' })).toBeInTheDocument()
  })

  it('clicking "+N" expands the remaining labels inline, without bubbling the click to a parent', async () => {
    const user = userEvent.setup()
    const onParentClick = vi.fn()

    render(
      <div onClick={onParentClick}>
        <CollapsedLabels labels={LABELS} />
      </div>
    )

    await user.click(screen.getByRole('button', { name: '+3' }))

    expect(screen.getByText('Arrays')).toBeInTheDocument()
    expect(screen.getByText('Linked Lists')).toBeInTheDocument()
    expect(screen.getByText('Trees')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^\+\d+$/ })).not.toBeInTheDocument()

    // This is the reported bug: clicking "+N" must never trigger whatever
    // click handler owns the row/card it sits inside (e.g. "open the bank").
    expect(onParentClick).not.toHaveBeenCalled()
  })

  it('renders an empty-state placeholder when there are no labels', () => {
    render(<CollapsedLabels labels={[]} emptyText="No labels" />)
    expect(screen.getByText('No labels')).toBeInTheDocument()
  })
})
