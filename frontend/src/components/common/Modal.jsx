import React, { useEffect, useId, useRef } from 'react'
import styles from './Modal.module.css'

export default function Modal ({ open, onClose, title, titleActions, children, footer, wide = false, xwide = false, xxwide = false }) {
  const titleId = useId()
  const dialogRef = useRef(null)
  // Keep the latest onClose in a ref so the effect below can stay keyed on
  // `open` alone -- re-running it (and re-stealing focus into the dialog)
  // every time a consumer passes a fresh onClose identity would yank focus
  // out from under whatever the user is typing inside the modal.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return

    function handleKeyDown (event) {
      if (event.key === 'Escape') {
        onCloseRef.current?.()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    dialogRef.current?.focus()

    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open])

  if (!open) return null

  return (
    <div className={styles.backdrop} role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className={`${styles.modal} ${xxwide ? styles.xxwide : xwide ? styles.xwide : wide ? styles.wide : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        {title && (
          <div className={styles.header}>
            <h3 id={titleId} className={styles.title}>{title}</h3>
            <div className={styles.headerActions}>
              {titleActions}
              <button
                type="button"
                className={styles.closeButton}
                onClick={onClose}
                aria-label="Close"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <div className={styles.body}>{children}</div>

        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>
  )
}
