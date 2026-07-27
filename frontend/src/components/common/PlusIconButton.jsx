import React from 'react'
import Tooltip from './Tooltip'
import styles from './PlusIconButton.module.css'

export default function PlusIconButton({ label, onClick, disabled }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        className={styles.button}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
      >
        <svg viewBox="0 0 24 24" className={styles.icon} aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </Tooltip>
  )
}
