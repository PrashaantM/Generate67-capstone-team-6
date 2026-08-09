import React, { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Tooltip from '../common/Tooltip'
import styles from './QuestionBankSelect.module.css'

export default function QuestionBankSelect ({
  banks,
  value,
  onChange,
  onPreview,
  linkedBankIds = new Set(),
  onUnlink,
  onClear,
  unlinkingBankId = null,
}) {
  const [open, setOpen] = useState(false)
  const [menuPosition, setMenuPosition] = useState(null)
  const wrapRef = useRef(null)
  const menuRef = useRef(null)

  // Portaled to document.body (rather than a normal in-flow child of .wrap)
  // so the menu can't be clipped by an overflow:hidden ancestor, and its
  // position tracks the trigger on scroll/resize instead of just closing.
  useLayoutEffect(() => {
    if (!open) {
      setMenuPosition(null)
      return undefined
    }

    function updatePosition () {
      if (!wrapRef.current) return
      const rect = wrapRef.current.getBoundingClientRect()
      setMenuPosition({ top: rect.bottom + 4, left: rect.left, width: rect.width })
    }
    updatePosition()

    function handlePointerDown (event) {
      if (wrapRef.current?.contains(event.target)) return
      if (menuRef.current?.contains(event.target)) return
      setOpen(false)
    }
    function handleEscape (event) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [open])

  const selectedBank = banks.find(bank => String(bank.bank_id) === String(value))
  const selectedBankIsLinked = selectedBank && linkedBankIds.has(selectedBank.bank_id)

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <div className={styles.trigger}>
        <button
          type="button"
          className={styles.triggerMain}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen(current => !current)}
        >
          {selectedBank ? (
            <span className={styles.triggerStack}>
              <span className={styles.triggerLabel}>Question bank</span>
              <span className={styles.triggerValue}>{selectedBank.bank_name}</span>
            </span>
          ) : (
            <span className={styles.triggerPlaceholder}>Question bank</span>
          )}
        </button>

        {selectedBank && (
          <Tooltip content={selectedBankIsLinked ? `Unlink ${selectedBank.bank_name}` : 'Clear selected question bank'}>
            <button
              type="button"
              className={styles.clearButton}
              aria-label={selectedBankIsLinked ? `Unlink ${selectedBank.bank_name}` : 'Clear selected question bank'}
              disabled={unlinkingBankId === selectedBank.bank_id}
              onClick={() => (onClear ? onClear(selectedBank.bank_id) : onChange(''))}
            >
              ×
            </button>
          </Tooltip>
        )}

        <button
          type="button"
          className={styles.caretButton}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label="Open question bank list"
          onClick={() => setOpen(current => !current)}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true" className={styles.caret}>
            <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {open && menuPosition && createPortal(
        <ul
          ref={menuRef}
          className={styles.menu}
          role="listbox"
          style={{
            position: 'fixed',
            top: menuPosition.top,
            left: menuPosition.left,
            width: Math.max(menuPosition.width, 340),
          }}
        >
          {banks.map(bank => {
            const linked = linkedBankIds.has(bank.bank_id)
            return <li key={bank.bank_id} className={styles.menuItem} role="option" aria-selected={String(bank.bank_id) === String(value)}>
              <button
                type="button"
                className={styles.menuItemLabel}
                onClick={() => {
                  onChange(String(bank.bank_id))
                  setOpen(false)
                }}
              >
                <span className={styles.bankName}>{bank.bank_name}</span>
                {linked && <span className={styles.linkedBadge}>Linked</span>}
              </button>
              {linked && onUnlink && (
                <Tooltip content={`Unlink ${bank.bank_name}`}>
                  <button
                    type="button"
                    className={styles.unlinkButton}
                    aria-label={`Unlink ${bank.bank_name}`}
                    disabled={unlinkingBankId === bank.bank_id}
                    onClick={() => {
                      setOpen(false)
                      onUnlink(bank.bank_id)
                    }}
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </Tooltip>
              )}
              <Tooltip content="Preview this question bank">
                <button
                  type="button"
                  className={styles.previewButton}
                  aria-label={`Preview ${bank.bank_name}`}
                  onClick={event => onPreview(bank.bank_id, event.currentTarget)}
                >
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z" />
                    <circle cx="10" cy="10" r="2.5" />
                  </svg>
                </button>
              </Tooltip>
            </li>
          })}
        </ul>,
        document.body
      )}
    </div>
  )
}
