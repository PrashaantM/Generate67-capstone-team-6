import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import useDragReorder from '../hooks/useDragReorder'

const ITEMS = [{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }]

function fakeEvent () {
  return { preventDefault: () => {}, stopPropagation: () => {} }
}

describe('useDragReorder', () => {
  it('previews an "after" drop position when dragging downward, and reorders to match', () => {
    let reordered = null
    const { result } = renderHook(() => useDragReorder(ITEMS, 'id', (next) => { reordered = next }))

    act(() => { result.current.handleProps(ITEMS[0]).onDragStart(fakeEvent()) }) // drag A
    act(() => { result.current.dropProps(ITEMS[2]).onDragOver(fakeEvent()) }) // over C

    // A (index 0) moving onto C (index 2) is a downward move — the item
    // lands AFTER the target once the earlier removal shifts things back,
    // so the indicator must point at the bottom edge, not the top.
    expect(result.current.dragOverId).toBe('C')
    expect(result.current.dragOverPosition).toBe('after')

    act(() => { result.current.dropProps(ITEMS[2]).onDrop(fakeEvent()) })

    expect(reordered).toEqual(['B', 'C', 'A', 'D'])
  })

  it('previews a "before" drop position when dragging upward, and reorders to match', () => {
    let reordered = null
    const { result } = renderHook(() => useDragReorder(ITEMS, 'id', (next) => { reordered = next }))

    act(() => { result.current.handleProps(ITEMS[3]).onDragStart(fakeEvent()) }) // drag D
    act(() => { result.current.dropProps(ITEMS[1]).onDragOver(fakeEvent()) }) // over B

    expect(result.current.dragOverId).toBe('B')
    expect(result.current.dragOverPosition).toBe('before')

    act(() => { result.current.dropProps(ITEMS[1]).onDrop(fakeEvent()) })

    expect(reordered).toEqual(['A', 'D', 'B', 'C'])
  })

  it('does not preview a position for the row currently being dragged', () => {
    const { result } = renderHook(() => useDragReorder(ITEMS, 'id', () => {}))

    act(() => { result.current.handleProps(ITEMS[0]).onDragStart(fakeEvent()) })
    act(() => { result.current.dropProps(ITEMS[0]).onDragOver(fakeEvent()) })

    expect(result.current.dragOverId).toBeNull()
    expect(result.current.dragOverPosition).toBeNull()
  })

  it('clears drag and preview state on dragend without a drop', () => {
    const { result } = renderHook(() => useDragReorder(ITEMS, 'id', () => {}))

    act(() => { result.current.handleProps(ITEMS[0]).onDragStart(fakeEvent()) })
    act(() => { result.current.dropProps(ITEMS[2]).onDragOver(fakeEvent()) })
    act(() => { result.current.handleProps(ITEMS[0]).onDragEnd() })

    expect(result.current.draggedId).toBeNull()
    expect(result.current.dragOverId).toBeNull()
    expect(result.current.dragOverPosition).toBeNull()
  })
})
