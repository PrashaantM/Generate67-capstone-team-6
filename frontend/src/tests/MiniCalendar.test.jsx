import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MiniCalendar from '../components/common/MiniCalendar'

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
})

function renderCalendar (props = {}) {
  const onChange = vi.fn()
  render(<MiniCalendar value="" onChange={onChange} {...props} />)
  return onChange
}

function getTextInput () {
  return screen.getByPlaceholderText('YYYY-MM-DD')
}

describe('MiniCalendar text input validation', () => {
  it('commits a valid typed date on blur', () => {
    const onChange = renderCalendar()
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '2026-03-15' } })
    fireEvent.blur(input)

    expect(onChange).toHaveBeenCalledWith('2026-03-15')
  })

  it('normalizes a valid date typed without leading zeros', () => {
    const onChange = renderCalendar()
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '2026-3-5' } })
    fireEvent.blur(input)

    expect(onChange).toHaveBeenCalledWith('2026-03-05')
  })

  it('clears the value when the field is emptied', () => {
    const onChange = renderCalendar({ value: '2026-03-15' })
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)

    expect(onChange).toHaveBeenCalledWith('')
  })

  it('rejects a day that would silently roll into the next month (Feb 30) and reverts the text', () => {
    const onChange = renderCalendar({ value: '2026-01-01' })
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '2026-02-30' } })
    fireEvent.blur(input)

    expect(onChange).not.toHaveBeenCalled()
    expect(input).toHaveValue('2026-01-01')
  })

  it('rejects a day that would silently roll into the next year (Dec 32) and reverts the text', () => {
    const onChange = renderCalendar({ value: '2026-01-01' })
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '2025-12-32' } })
    fireEvent.blur(input)

    expect(onChange).not.toHaveBeenCalled()
    expect(input).toHaveValue('2026-01-01')
  })

  it('rejects a month above 12 and reverts the text', () => {
    const onChange = renderCalendar({ value: '2026-01-01' })
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '2026-13-01' } })
    fireEvent.blur(input)

    expect(onChange).not.toHaveBeenCalled()
    expect(input).toHaveValue('2026-01-01')
  })

  it('rejects an April 31st (April only has 30 days) and reverts the text', () => {
    const onChange = renderCalendar({ value: '2026-01-01' })
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '2026-04-31' } })
    fireEvent.blur(input)

    expect(onChange).not.toHaveBeenCalled()
    expect(input).toHaveValue('2026-01-01')
  })

  it('accepts Feb 29 on a leap year', () => {
    const onChange = renderCalendar()
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '2024-02-29' } })
    fireEvent.blur(input)

    expect(onChange).toHaveBeenCalledWith('2024-02-29')
  })

  it('rejects Feb 29 on a non-leap year and reverts the text', () => {
    const onChange = renderCalendar({ value: '2026-01-01' })
    const input = getTextInput()

    fireEvent.change(input, { target: { value: '2026-02-29' } })
    fireEvent.blur(input)

    expect(onChange).not.toHaveBeenCalled()
    expect(input).toHaveValue('2026-01-01')
  })
})

describe('MiniCalendar popover date picking', () => {
  it('selects a day from the grid, calls onChange, and closes the popover', () => {
    const onChange = renderCalendar({ value: '2026-03-01' })

    fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }))
    expect(screen.getByRole('dialog', { name: 'Choose a date' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '15' }))

    expect(onChange).toHaveBeenCalledWith('2026-03-15')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('disables days before the min date', () => {
    renderCalendar({ value: '', min: '2026-03-10' })

    fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }))

    expect(screen.getByRole('button', { name: '9' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '10' })).not.toBeDisabled()
  })
})

describe('MiniCalendar year picker range', () => {
  it('caps the year list to a reasonable window around the current year instead of going to 9999', () => {
    renderCalendar({ value: '2026-03-01' })

    fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Year' }))

    const yearListbox = within(screen.getByRole('listbox', { name: 'Year options' }))
    const options = yearListbox.getAllByRole('option')
    const currentYear = new Date().getFullYear()

    expect(options.length).toBeLessThan(60)
    expect(yearListbox.queryByRole('option', { name: '9999' })).not.toBeInTheDocument()
    expect(yearListbox.getByRole('option', { name: String(currentYear) })).toBeInTheDocument()
  })

  it('extends the upper bound to include a far-future selected date', () => {
    renderCalendar({ value: '2200-01-01' })

    fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Year' }))

    expect(screen.getByRole('option', { name: '2200' })).toBeInTheDocument()
  })

  it('selecting a year updates the displayed month view', () => {
    renderCalendar({ value: '2026-03-01' })

    fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Year' }))
    fireEvent.click(screen.getByRole('option', { name: '2030' }))

    expect(screen.getByRole('button', { name: 'Year' })).toHaveTextContent('2030')
  })
})
