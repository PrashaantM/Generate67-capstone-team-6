import React, { useEffect, useRef, useState } from 'react'
import styles from './QuestionBankSelect.module.css'

export default function QuestionBankSelect ({ banks, value, onChange, onPreview }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    function handlePointerDown (event) {
      if (!wrapRef.current?.contains(event.target)) setOpen(false)
    }
    function handleEscape (event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  const selectedBank = banks.find(bank => String(bank.bank_id) === String(value))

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
          <button
            type="button"
            className={styles.clearButton}
            aria-label="Clear selected question bank"
            title="Clear selected question bank"
            onClick={() => onChange('')}
          >
            ×
          </button>
        )}

        <button
          type="button"
          className={styles.caretButton}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label="Open question bank list"
          onClick={() => setOpen(current => !current)}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className={styles.caret}>
            <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {open && (
        <ul className={styles.menu} role="listbox">
          {banks.map(bank => (
            <li key={bank.bank_id} className={styles.menuItem} role="option" aria-selected={String(bank.bank_id) === String(value)}>
              <button
                type="button"
                className={styles.menuItemLabel}
                onClick={() => {
                  onChange(String(bank.bank_id))
                  setOpen(false)
                }}
              >
                {bank.bank_name}
              </button>
              <button
                type="button"
                className={styles.previewButton}
                aria-label={`Preview ${bank.bank_name}`}
                title="Preview this question bank"
                onClick={event => onPreview(bank.bank_id, event.currentTarget)}
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z" />
                  <circle cx="10" cy="10" r="2.5" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
