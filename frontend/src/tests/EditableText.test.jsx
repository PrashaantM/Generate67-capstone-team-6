import React from 'react'
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import EditableText from '../components/common/EditableText'

describe('EditableText', () => {
  it('handles a scrubbed null PII value without crashing or saving on untouched blur', async () => {
    const onSave = vi.fn()
    const { container } = render(
      <EditableText
        value={null}
        onSave={onSave}
        ariaLabel="Scrubbed student number"
        className="scrubbed-pii-cell"
      />
    )

    const display = container.querySelector('.scrubbed-pii-cell')
    expect(display).toBeInTheDocument()
    expect(display).toHaveTextContent('')

    fireEvent.doubleClick(display)

    const input = screen.getByLabelText('Scrubbed student number')
    expect(input).toHaveValue('')

    fireEvent.blur(input)

    await waitFor(() => {
      expect(screen.queryByLabelText('Scrubbed student number')).not.toBeInTheDocument()
    })
    expect(onSave).not.toHaveBeenCalled()
  })

  it('still saves a newly entered string when starting from null', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    const { container } = render(
      <EditableText
        value={null}
        onSave={onSave}
        ariaLabel="Scrubbed student number"
        className="scrubbed-pii-cell"
      />
    )

    fireEvent.doubleClick(container.querySelector('.scrubbed-pii-cell'))
    const input = screen.getByLabelText('Scrubbed student number')
    fireEvent.change(input, { target: { value: '12345678' } })
    fireEvent.blur(input)

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith('12345678')
    })
  })
})
