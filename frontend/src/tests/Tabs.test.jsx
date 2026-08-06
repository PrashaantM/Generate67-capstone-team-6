import React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Tabs from '../components/common/Tabs'

const OPTIONS = [
  { value: 'All', label: 'All' },
  { value: 'Active', label: 'Active' },
  { value: 'Inactive', label: 'Inactive' },
]

function Harness({ value, onChangeSpy, disabled = false }) {
  const [current, setCurrent] = React.useState(value)
  return (
    <>
      <Tabs
        value={current}
        onChange={(next) => {
          onChangeSpy?.(next)
          setCurrent(next)
        }}
        options={OPTIONS}
        ariaLabel="Filter by status"
        idPrefix="status"
        panelId="status-panel"
        disabled={disabled}
      />
      <div id="status-panel" role="tabpanel" aria-labelledby={`status-tab-${current}`} tabIndex={0}>
        {current} panel content
      </div>
    </>
  )
}

describe('Tabs', () => {
  it('connects each tab to its panel via id/aria-controls, and the panel back via aria-labelledby', () => {
    render(<Harness value="All" />)

    const tabs = screen.getAllByRole('tab')
    tabs.forEach((tab) => {
      expect(tab).toHaveAttribute('aria-controls', 'status-panel')
    })

    const activeTab = screen.getByRole('tab', { name: 'All' })
    expect(activeTab).toHaveAttribute('id', 'status-tab-All')

    const panel = screen.getByRole('tabpanel')
    expect(panel).toHaveAttribute('id', 'status-panel')
    expect(panel).toHaveAttribute('aria-labelledby', 'status-tab-All')
  })

  it('marks exactly one tab selected and gives only it a 0 tabIndex (roving tabindex)', () => {
    render(<Harness value="Active" />)

    const all = screen.getByRole('tab', { name: 'All' })
    const active = screen.getByRole('tab', { name: 'Active' })
    const inactive = screen.getByRole('tab', { name: 'Inactive' })

    expect(active).toHaveAttribute('aria-selected', 'true')
    expect(all).toHaveAttribute('aria-selected', 'false')
    expect(inactive).toHaveAttribute('aria-selected', 'false')

    expect(active).toHaveAttribute('tabIndex', '0')
    expect(all).toHaveAttribute('tabIndex', '-1')
    expect(inactive).toHaveAttribute('tabIndex', '-1')
  })

  it('moves selection and focus with ArrowRight/ArrowLeft, wrapping at the ends', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    render(<Harness value="All" onChangeSpy={onChangeSpy} />)

    screen.getByRole('tab', { name: 'All' }).focus()

    await user.keyboard('{ArrowRight}')
    expect(onChangeSpy).toHaveBeenLastCalledWith('Active')
    expect(screen.getByRole('tab', { name: 'Active' })).toHaveFocus()

    await user.keyboard('{ArrowRight}')
    expect(onChangeSpy).toHaveBeenLastCalledWith('Inactive')
    expect(screen.getByRole('tab', { name: 'Inactive' })).toHaveFocus()

    // Wraps back around to the first tab.
    await user.keyboard('{ArrowRight}')
    expect(onChangeSpy).toHaveBeenLastCalledWith('All')
    expect(screen.getByRole('tab', { name: 'All' })).toHaveFocus()

    // Wraps backward to the last tab.
    await user.keyboard('{ArrowLeft}')
    expect(onChangeSpy).toHaveBeenLastCalledWith('Inactive')
    expect(screen.getByRole('tab', { name: 'Inactive' })).toHaveFocus()
  })

  it('jumps to the first/last tab on Home/End', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    render(<Harness value="Active" onChangeSpy={onChangeSpy} />)

    screen.getByRole('tab', { name: 'Active' }).focus()

    await user.keyboard('{End}')
    expect(onChangeSpy).toHaveBeenLastCalledWith('Inactive')
    expect(screen.getByRole('tab', { name: 'Inactive' })).toHaveFocus()

    await user.keyboard('{Home}')
    expect(onChangeSpy).toHaveBeenLastCalledWith('All')
    expect(screen.getByRole('tab', { name: 'All' })).toHaveFocus()
  })

  it('ignores arrow-key navigation while disabled', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    render(<Harness value="All" onChangeSpy={onChangeSpy} disabled />)

    const all = screen.getByRole('tab', { name: 'All' })
    all.focus()
    await user.keyboard('{ArrowRight}')

    expect(onChangeSpy).not.toHaveBeenCalled()
    expect(all).toHaveAttribute('aria-selected', 'true')
  })

  it('changes selection on click', async () => {
    const user = userEvent.setup()
    const onChangeSpy = vi.fn()
    render(<Harness value="All" onChangeSpy={onChangeSpy} />)

    await user.click(screen.getByRole('tab', { name: 'Inactive' }))
    expect(onChangeSpy).toHaveBeenCalledWith('Inactive')
    expect(screen.getByRole('tab', { name: 'Inactive' })).toHaveAttribute('aria-selected', 'true')
  })
})
