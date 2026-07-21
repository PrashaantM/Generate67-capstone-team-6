import { useState } from 'react'

export default function useDragReorder(items, idKey, onReorder) {
  const [draggedId, setDraggedId] = useState(null)
  const [dragOverId, setDragOverId] = useState(null)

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
      },
    }
  }

  function dropProps(item) {
    return {
      onDragOver: (e) => {
        e.preventDefault()
        if (draggedId != null && draggedId !== item[idKey]) {
          setDragOverId(item[idKey])
        }
      },
      onDragLeave: () => {
        setDragOverId((current) => (current === item[idKey] ? null : current))
      },
      onDrop: (e) => {
        e.preventDefault()
        setDragOverId(null)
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

  return { handleProps, dropProps, draggedId, dragOverId }
}
