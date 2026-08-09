import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './Dropdown.module.css'

const VIEWPORT_MARGIN = 8
const TRIGGER_GAP = 6

function clamp (value, min, max) {
  return Math.min(Math.max(value, min), max)
}

// Generic anchored dropdown used for every filter picker and per-row "more
// actions" menu on the platform, so they all open/close/behave identically
// instead of each screen growing its own popover logic.
//
// The panel is portaled into document.body and fixed-positioned from the
// trigger's bounding rect (the same approach Tooltip uses) rather than
// living inside the trigger's own DOM subtree. That matters here: a table
// wrapper needs `overflow-x: auto` for narrow screens, but per the CSS
// overflow spec that silently forces `overflow-y` to `auto` too, which
// would clip an in-tree absolutely-positioned panel for any row near the
// table's edge. Portaling escapes that entirely, and lets the panel flip
// above the trigger when there isn't room below, so it's never clipped and
// never forces a scroll just to read it.
//
// `trigger` and `children` are render props: the caller supplies its own
// button markup (label, aria-expanded) and panel content, while this
// component owns the shared behavior — outside-click to close, Escape to
// close, and closing after an item inside calls the `close` it's handed.
export default function Dropdown ({ trigger, children, align = 'left', placement = 'bottom', panelClassName, matchTriggerWidth = false }) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState(null)
  const rootRef = useRef(null)
  const panelRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined

    function handlePointerDown (event) {
      const insideTrigger = rootRef.current && rootRef.current.contains(event.target)
      const insidePanel = panelRef.current && panelRef.current.contains(event.target)
      if (!insideTrigger && !insidePanel) setOpen(false)
    }
    function handleKeyDown (event) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return undefined
    }

    function reposition () {
      const trigger = rootRef.current
      const panel = panelRef.current
      if (!trigger || !panel) return

      const triggerRect = trigger.getBoundingClientRect()
      const panelRect = panel.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight

      let top
      if (placement === 'top') {
        // Preferred side is above the trigger (e.g. a card's bottom-corner
        // "more actions" button, where opening downward would spill past
        // the card into the grid below) -- flip to below only if there's
        // not enough room above.
        top = triggerRect.top - panelRect.height - TRIGGER_GAP
        if (top < VIEWPORT_MARGIN) {
          const flippedTop = triggerRect.bottom + TRIGGER_GAP
          top = flippedTop + panelRect.height <= vh - VIEWPORT_MARGIN
            ? flippedTop
            : clamp(top, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vh - panelRect.height - VIEWPORT_MARGIN))
        }
      } else {
        top = triggerRect.bottom + TRIGGER_GAP
        if (top + panelRect.height > vh - VIEWPORT_MARGIN) {
          const flippedTop = triggerRect.top - panelRect.height - TRIGGER_GAP
          top = flippedTop >= VIEWPORT_MARGIN
            ? flippedTop
            : clamp(top, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vh - panelRect.height - VIEWPORT_MARGIN))
        }
      }

      let left = align === 'right' ? triggerRect.right - panelRect.width : triggerRect.left
      left = clamp(left, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - panelRect.width - VIEWPORT_MARGIN))

      setPosition({ top, left, width: matchTriggerWidth ? triggerRect.width : undefined })
    }

    reposition()
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open, align, placement, matchTriggerWidth])

  function close () {
    setOpen(false)
  }

  return (
    <div className={styles.root} ref={rootRef}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && createPortal(
        <div
          ref={panelRef}
          className={`${styles.panel} ${panelClassName || ''}`}
          style={position ? { top: position.top, left: position.left, width: position.width } : { top: -9999, left: -9999 }}
        >
          {typeof children === 'function' ? children({ close }) : children}
        </div>,
        document.body
      )}
    </div>
  )
}
