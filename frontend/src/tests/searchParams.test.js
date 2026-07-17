import { describe, expect, it, vi } from 'vitest'

import { updateSearchParam } from '../utils/searchParams'

describe('updateSearchParam', () => {
  it('merges one key without dropping sibling query params', () => {
    const setSearchParams = vi.fn()
    const current = new URLSearchParams('offering=9&filter=active')

    updateSearchParam(current, setSearchParams, 'tab', 'export')

    expect(setSearchParams).toHaveBeenCalledTimes(1)
    const [next, options] = setSearchParams.mock.calls[0]
    expect(next.get('offering')).toBe('9')
    expect(next.get('filter')).toBe('active')
    expect(next.get('tab')).toBe('export')
    expect(options).toEqual({ replace: true })
  })

  it('deletes a key when the value is empty', () => {
    const setSearchParams = vi.fn()
    const current = new URLSearchParams('tab=export&offering=9')

    updateSearchParam(current, setSearchParams, 'tab', null)

    const [next] = setSearchParams.mock.calls[0]
    expect(next.get('tab')).toBeNull()
    expect(next.get('offering')).toBe('9')
  })
})
