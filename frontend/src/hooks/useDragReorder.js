import { useState } from 'react'

// Smallest index among the group's members, used as a stable anchor for
// deciding drag direction — independent of which specific row was grabbed.
function groupAnchorIndex(ids, groupIdSet) {
  let anchor = -1
  ids.forEach((id, index) => {
    if (groupIdSet.has(id) && (anchor === -1 || index < anchor)) anchor = index
  })
  return anchor
}

// getGroupIds(draggedItem) is optional -- when it returns more than one id
// (e.g. a multi-row selection that includes the dragged row), the whole
// group is moved together as a contiguous block, keeping each member's
// relative order from the original list rather than the order they were
// selected in.
export default function useDragReorder(items, idKey, onReorder, getGroupIds) {
  const [draggedId, setDraggedId] = useState(null)
  const [dragOverId, setDragOverId] = useState(null)
  const [dragOverPosition, setDragOverPosition] = useState(null)

  function resolveGroupIdSet(draggedItem) {
    if (!draggedItem) return new Set()
    const ids = getGroupIds ? getGroupIds(draggedItem) : null
    return new Set(ids && ids.length > 0 ? ids : [draggedItem[idKey]])
  }

  function handleProps(item) {
    return {
      draggable: true,
      onDragStart: (e) => {
        e.stopPropagation()
        // draggable lives on a narrow handle (e.g. a grip icon) so the rest
        // of the row can host click/drag-select instead -- but the ghost
        // preview should still show the whole row, not just the handle.
        const row = e.currentTarget && e.currentTarget.closest ? e.currentTarget.closest('tr') : null
        if (row && e.dataTransfer && e.dataTransfer.setDragImage) {
          const rect = row.getBoundingClientRect()
          e.dataTransfer.setDragImage(row, e.clientX - rect.left, e.clientY - rect.top)
        }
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
        if (draggedId == null) return
        const draggedItem = items.find((i) => i[idKey] === draggedId)
        const groupIdSet = resolveGroupIdSet(draggedItem)
        if (groupIdSet.has(item[idKey])) return
        const ids = items.map((i) => i[idKey])
        const anchorIndex = groupAnchorIndex(ids, groupIdSet)
        const targetIndex = ids.indexOf(item[idKey])
        setDragOverId(item[idKey])
        // The reorder below removes the dragged group first, then re-inserts
        // it at the target's index within the shortened array — for a
        // downward move that lands the group AFTER the target (the removal
        // shifts everything past the source back), not before it. Point the
        // indicator at whichever edge actually matches that. Anchor on the
        // group's leading (smallest-index) member rather than whichever
        // specific row was grabbed, so a straddling multi-row selection
        // gives the same direction no matter which member started the drag.
        setDragOverPosition(anchorIndex < targetIndex ? 'after' : 'before')
      },
      onDragLeave: () => {
        setDragOverId((current) => (current === item[idKey] ? null : current))
      },
      onDrop: (e) => {
        e.preventDefault()
        setDragOverId(null)
        setDragOverPosition(null)
        if (draggedId == null) return
        const draggedItem = items.find((i) => i[idKey] === draggedId)
        const groupIdSet = resolveGroupIdSet(draggedItem)
        if (groupIdSet.has(item[idKey])) {
          setDraggedId(null)
          return
        }
        const ids = items.map((i) => i[idKey])
        const anchorIndex = groupAnchorIndex(ids, groupIdSet)
        const targetIndex = ids.indexOf(item[idKey])
        if (anchorIndex === -1 || targetIndex === -1) {
          setDraggedId(null)
          return
        }
        const groupIds = ids.filter((id) => groupIdSet.has(id))
        const remaining = ids.filter((id) => !groupIdSet.has(id))
        const targetIndexInRemaining = remaining.indexOf(item[idKey])
        const insertAt = anchorIndex < targetIndex ? targetIndexInRemaining + 1 : targetIndexInRemaining
        const next = [...remaining]
        next.splice(insertAt, 0, ...groupIds)
        onReorder(next)
        setDraggedId(null)
      },
    }
  }

  return { handleProps, dropProps, draggedId, dragOverId, dragOverPosition }
}
