import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './PopoverCard.module.css'

export default function PopoverCard ({ open, onClose, anchorEl, children }) {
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

  useEffect(() => {
    if (!open) return

    function handlePointerDown (event) {
      if (cardRef.current?.contains(event.target)) return
      if (anchorEl?.contains(event.target)) return
      onClose()
    }
    function handleKeyDown (event) {
      if (event.key === 'Escape') onClose()
    }
    function handleScroll () {
      onClose()
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [open, onClose, anchorEl])

  if (!open || !position) return null

  return createPortal(
    <div
      ref={cardRef}
      role="dialog"
      className={styles.card}
      style={{ top: position.top, left: position.left }}
      onClick={(event) => event.stopPropagation()}
    >
      {children}
    </div>,
    document.body
  )
}
