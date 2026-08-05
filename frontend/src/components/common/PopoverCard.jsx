import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import usePopoverDismiss from '../../hooks/usePopoverDismiss'
import styles from './PopoverCard.module.css'

const VIEWPORT_MARGIN = 12

export default function PopoverCard ({ open, onClose, anchorEl, children, className, style }) {
  const cardRef = useRef(null)
  const [position, setPosition] = useState(null)

  useLayoutEffect(() => {
    if (!open || !anchorEl) {
      setPosition(null)
      return
    }
    const rect = anchorEl.getBoundingClientRect()
    setPosition({ top: rect.bottom + 6, left: rect.left })
  }, [open, anchorEl])

  // Clamp the card within the viewport once its real size is known, flipping
  // above the anchor when there isn't room below (e.g. the anchor is near
  // the bottom of the page).
  useLayoutEffect(() => {
    if (!open || !position || !anchorEl || !cardRef.current) return
    const card = cardRef.current.getBoundingClientRect()
    const anchor = anchorEl.getBoundingClientRect()

    let nextTop = position.top
    let nextLeft = position.left

    if (card.bottom > window.innerHeight - VIEWPORT_MARGIN) {
      const spaceAbove = anchor.top - VIEWPORT_MARGIN
      nextTop = spaceAbove >= card.height
        ? anchor.top - card.height - 6
        : Math.max(VIEWPORT_MARGIN, window.innerHeight - card.height - VIEWPORT_MARGIN)
    }

    if (card.right > window.innerWidth - VIEWPORT_MARGIN) {
      nextLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - card.width - VIEWPORT_MARGIN)
    }

    if (nextTop !== position.top || nextLeft !== position.left) {
      setPosition({ top: nextTop, left: nextLeft })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, position, anchorEl])

  usePopoverDismiss(open, onClose, [cardRef, anchorEl])

  useEffect(() => {
    if (!open) return

    function handleReposition () {
      if (!anchorEl) return
      const rect = anchorEl.getBoundingClientRect()
      setPosition({ top: rect.bottom + 6, left: rect.left })
    }

    window.addEventListener('scroll', handleReposition, true)
    window.addEventListener('resize', handleReposition)
    return () => {
      window.removeEventListener('scroll', handleReposition, true)
      window.removeEventListener('resize', handleReposition)
    }
  }, [open, anchorEl])

  if (!open || !position) return null

  return createPortal(
    <div
      ref={cardRef}
      role="dialog"
      className={`${styles.card}${className ? ` ${className}` : ''}`}
      style={{ top: position.top, left: position.left, ...style }}
      onClick={(event) => event.stopPropagation()}
    >
      {children}
    </div>,
    document.body
  )
}
