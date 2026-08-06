import { useCallback, useEffect, useRef, useState } from 'react'

function loadWidths (storageKey) {
  try {
    const raw = window.localStorage.getItem(storageKey)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveWidths (storageKey, widths) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(widths))
  } catch {
    // Ignore storage failures -- the resize just won't persist across reloads.
  }
}

// Drag-to-resize pixel widths for one or more named columns in a flex row,
// persisted to localStorage under `storageKey`. A column absent from the
// returned `widths` map has never been dragged (or was reset) -- callers
// fall back to their own default CSS/flex sizing in that case, the same way
// the Courses page's sidebar/workspace split falls back to its CSS 28%/72%
// default until the user drags the divider.
//
// Delta-based (mouse movement since drag start, not absolute mouse
// position) so it works the same whether the column sits at the container's
// edge (a single sidebar/workspace split) or in the middle of several
// columns (a divider whose own offset from the container edge depends on
// how wide the earlier columns currently are).
export default function useResizableSplit (storageKey, { min = 200, max = 900 } = {}) {
  const [widths, setWidths] = useState(() => loadWidths(storageKey))
  const [resizingKey, setResizingKey] = useState(null)
  const dragRef = useRef(null)

  const startResizing = useCallback((columnKey, currentWidthRef) => (event) => {
    event.preventDefault()
    const startWidth =
      widths[columnKey] ?? currentWidthRef?.current?.getBoundingClientRect().width ?? min * 2
    dragRef.current = { columnKey, startX: event.clientX, startWidth }
    setResizingKey(columnKey)
  }, [widths, min])

  const resetWidth = useCallback((columnKey) => {
    setWidths((current) => {
      if (!(columnKey in current)) return current
      const next = { ...current }
      delete next[columnKey]
      saveWidths(storageKey, next)
      return next
    })
  }, [storageKey])

  useEffect(() => {
    if (!resizingKey) return undefined

    function handleMouseMove (event) {
      const drag = dragRef.current
      if (!drag) return
      const delta = event.clientX - drag.startX
      const nextWidth = Math.min(max, Math.max(min, drag.startWidth + delta))
      setWidths((current) => ({ ...current, [drag.columnKey]: nextWidth }))
    }

    function stopResizing () {
      dragRef.current = null
      setResizingKey(null)
      setWidths((current) => {
        saveWidths(storageKey, current)
        return current
      })
    }

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', stopResizing)
    // A mouseup outside the browser window (e.g. over the OS taskbar) never
    // reaches window, so the drag would otherwise stay stuck active.
    window.addEventListener('blur', stopResizing)
    return () => {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', stopResizing)
      window.removeEventListener('blur', stopResizing)
    }
  }, [resizingKey, min, max, storageKey])

  return { widths, resizingKey, startResizing, resetWidth }
}
