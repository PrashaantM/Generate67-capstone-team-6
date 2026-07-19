import React from 'react'
import styles from './IconButton.module.css'

const ICONS = {
  duplicate: 'M7 3h9a1 1 0 011 1v9M4 7h9a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1z',
  finalize: 'M4 10.5l4 4 8-9',
  upload: 'M10 13V3m0 0L6 7m4-4l4 4M4 15v1a2 2 0 002 2h8a2 2 0 002-2v-1',
  analytics: 'M4 16V9m4 7V4m4 12v-6m4 6V7',
  archive: 'M3 5h14v3H3V5zm1 3h12v8a1 1 0 01-1 1H5a1 1 0 01-1-1V8zm4 3h4',
}

export default function IconButton ({
  icon,
  label,
  onClick,
  disabled = false,
  danger = false,
  type = 'button',
  className = '',
}) {
  const path = ICONS[icon]

  return (
    <span className={styles.wrap}>
      <button
        type={type}
        className={`${styles.button} ${danger ? styles.danger : ''} ${className}`}
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
      >
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d={path} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <span className={styles.tooltip} role="tooltip">{label}</span>
    </span>
  )
}
