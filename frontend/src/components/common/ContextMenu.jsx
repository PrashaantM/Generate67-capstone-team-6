import React, { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import usePopoverDismiss from '../../hooks/usePopoverDismiss'
import styles from './ContextMenu.module.css'

const VIEWPORT_MARGIN = 8

// A right-click (or long-press) menu anchored to a cursor position rather
// than a DOM element -- see PopoverCard for the anchored equivalent.
export default function ContextMenu ({ open, x, y, onClose, header, items }) {
  const menuRef = useRef(null)
  const [position, setPosition] = useState({ top: y, left: x })

  useLayoutEffect(() => {
    if (open) setPosition({ top: y, left: x })
  }, [open, x, y])

  // Clamp within the viewport once the menu's real size is known.
  useLayoutEffect(() => {
    if (!open || !menuRef.current) return
    const rect = menuRef.current.getBoundingClientRect()
    let nextTop = position.top
    let nextLeft = position.left

    if (rect.bottom > window.innerHeight - VIEWPORT_MARGIN) {
      nextTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - rect.height - VIEWPORT_MARGIN)
    }
    if (rect.right > window.innerWidth - VIEWPORT_MARGIN) {
      nextLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - rect.width - VIEWPORT_MARGIN)
    }

    if (nextTop !== position.top || nextLeft !== position.left) {
      setPosition({ top: nextTop, left: nextLeft })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, position])

  usePopoverDismiss(open, onClose, [menuRef])

  if (!open) return null

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      className={styles.menu}
      style={{ top: position.top, left: position.left }}
      onClick={(event) => event.stopPropagation()}
    >
      {header && <div className={styles.header}>{header}</div>}
      {items.map(({ label, onClick, danger, disabled }) => (
        <button
          key={label}
          type="button"
          role="menuitem"
          className={`${styles.item}${danger ? ' ' + styles.danger : ''}`}
          disabled={disabled}
          onClick={() => {
            onClose()
            onClick()
          }}
        >
          {label}
        </button>
      ))}
    </div>,
    document.body
  )
}
