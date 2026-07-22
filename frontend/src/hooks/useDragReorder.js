import { useState } from 'react'

export default function useDragReorder(items, idKey, onReorder) {
  const [draggedId, setDraggedId] = useState(null)
  const [dragOverId, setDragOverId] = useState(null)
  const [dragOverPosition, setDragOverPosition] = useState(null)

  function handleProps(item) {
    return {
      draggable: true,
      onDragStart: (e) => {
        e.stopPropagation()
        setDraggedId(item[idKey])
      },
      onDragEnd: () => {
        setDraggedId(null)
        setDragOverId(null)
        setDragOverPosition(null)
      },
    }
  }

  function dropProps(item) {
    return {
      onDragOver: (e) => {
        e.preventDefault()
        if (draggedId == null || draggedId === item[idKey]) return
        const ids = items.map((i) => i[idKey])
        const draggedIndex = ids.indexOf(draggedId)
        const targetIndex = ids.indexOf(item[idKey])
        setDragOverId(item[idKey])
        // The reorder below removes the dragged item first, then re-inserts
        // it at the target's index within the shortened array — for a
        // downward move that lands the item AFTER the target (the removal
        // shifts everything past the source back by one), not before it.
        // Point the indicator at whichever edge actually matches that.
        setDragOverPosition(draggedIndex < targetIndex ? 'after' : 'before')
      },
      onDragLeave: () => {
        setDragOverId((current) => (current === item[idKey] ? null : current))
      },
      onDrop: (e) => {
        e.preventDefault()
        setDragOverId(null)
        setDragOverPosition(null)
        if (draggedId == null || draggedId === item[idKey]) return
        const ids = items.map((i) => i[idKey])
        const from = ids.indexOf(draggedId)
        const to = ids.indexOf(item[idKey])
        if (from === -1 || to === -1) return
        const next = [...ids]
        next.splice(from, 1)
        next.splice(to, 0, draggedId)
        onReorder(next)
        setDraggedId(null)
      },
    }
  }

  return { handleProps, dropProps, draggedId, dragOverId, dragOverPosition }
}
