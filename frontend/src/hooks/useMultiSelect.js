import { useCallback, useEffect, useRef, useState } from 'react'

// File-explorer-style multi-select: a "Select" mode toggle, then click to
// toggle one item, shift-click to select a contiguous range, or
// mousedown-then-drag across items to extend that same range live.
//
// This is the exact interaction originally built for the question list
// (QuestionBankDetailPage) and is now shared so every selectable
// list/grid/table on the platform (bank table, bank cards, question list)
// behaves identically instead of growing its own selection logic.
//
// `ids` must be the currently-rendered item ids in display order — range
// selection is computed by slicing this array between two indices, so it
// needs to reflect whatever filtering/sorting is active right now.
export default function useMultiSelect (ids) {
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())

  // Mirrors the mousedown/mouseenter/click trio used for drag-range
  // selection: dragging tracks whether a drag is in progress, moved
  // distinguishes "dragged across items" from "just clicked".
  const dragRef = useRef({ dragging: false, moved: false })
  const lastClickedIndexRef = useRef(null)

  useEffect(() => {
    function handleMouseUp () {
      dragRef.current.dragging = false
    }
    document.addEventListener('mouseup', handleMouseUp)
    return () => document.removeEventListener('mouseup', handleMouseUp)
  }, [])

  const toggle = useCallback((id) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set())
    lastClickedIndexRef.current = null
  }, [])

  const enterSelectionMode = useCallback(() => setSelectionMode(true), [])

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false)
    clearSelection()
  }, [clearSelection])

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((current) => {
      if (current) clearSelection()
      return !current
    })
  }, [clearSelection])

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((current) => {
      if (ids.length > 0 && ids.every((id) => current.has(id))) return new Set()
      return new Set(ids)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(',')])

  // event.target.closest('[data-row-selection-ignore]') lets a row/card
  // carve out sub-areas (an "Open" button, a per-item action menu, an
  // inline label editor) that should keep behaving normally instead of
  // participating in click/drag selection.
  function handleItemMouseDown (event, index) {
    if (!selectionMode || event.button !== 0) return
    if (event.target.closest('[data-row-selection-ignore]')) return
    if (event.shiftKey) {
      dragRef.current = { dragging: false, moved: false }
      return
    }
    dragRef.current = { dragging: true, moved: false }
    lastClickedIndexRef.current = index
  }

  function handleItemMouseEnter (index) {
    if (!selectionMode || !dragRef.current.dragging) return
    dragRef.current.moved = true
    const [start, end] = [lastClickedIndexRef.current, index].sort((a, b) => a - b)
    setSelectedIds(new Set(ids.slice(start, end + 1)))
  }

  function handleItemClick (event, id, index) {
    if (!selectionMode) return
    if (event.target.closest('[data-row-selection-ignore]')) return
    if (dragRef.current.moved) {
      dragRef.current.moved = false
      return
    }
    if (event.shiftKey) {
      const anchor = lastClickedIndexRef.current ?? index
      const [start, end] = [anchor, index].sort((a, b) => a - b)
      setSelectedIds(new Set(ids.slice(start, end + 1)))
      lastClickedIndexRef.current = anchor
      return
    }
    toggle(id)
    lastClickedIndexRef.current = index
  }

  return {
    selectionMode,
    selectedIds,
    isSelected: (id) => selectedIds.has(id),
    allSelected: ids.length > 0 && ids.every((id) => selectedIds.has(id)),
    enterSelectionMode,
    exitSelectionMode,
    toggleSelectionMode,
    clearSelection,
    toggleSelectAll,
    toggleOne: toggle,
    handleItemMouseDown,
    handleItemMouseEnter,
    handleItemClick,
  }
}
