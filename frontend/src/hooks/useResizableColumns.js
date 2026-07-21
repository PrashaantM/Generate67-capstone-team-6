import { useCallback, useEffect, useRef, useState } from 'react'

const MIN_COLUMN_WIDTH = 60

export default function useResizableColumns (defaultWidths = {}) {
  const [widths, setWidths] = useState(defaultWidths)
  const dragState = useRef(null)

  const handleMouseMove = useCallback((event) => {
    const drag = dragState.current
    if (!drag) return
    const delta = event.clientX - drag.startX
    const nextWidth = Math.max(MIN_COLUMN_WIDTH, drag.startWidth + delta)
    setWidths((current) => ({ ...current, [drag.columnKey]: nextWidth }))
  }, [])

  const stopResizing = useCallback(() => {
    dragState.current = null
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', stopResizing)
    window.removeEventListener('blur', stopResizing)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }, [handleMouseMove])

  const startResizing = useCallback((columnKey, currentWidth) => (event) => {
    event.preventDefault()
    dragState.current = {
      columnKey,
      startX: event.clientX,
      startWidth: currentWidth ?? MIN_COLUMN_WIDTH * 2,
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', stopResizing)
    // A mouseup outside the browser window (e.g. over the OS taskbar) never
    // reaches document, so the drag would otherwise stay stuck active.
    window.addEventListener('blur', stopResizing)
  }, [handleMouseMove, stopResizing])

  useEffect(() => {
    return () => stopResizing()
  }, [stopResizing])

  function resizeHandleProps (columnKey, currentWidth) {
    return {
      onMouseDown: startResizing(columnKey, currentWidth ?? widths[columnKey]),
    }
  }

  function columnStyle (columnKey) {
    return widths[columnKey] ? { width: widths[columnKey] } : undefined
  }

  return { widths, resizeHandleProps, columnStyle }
}
