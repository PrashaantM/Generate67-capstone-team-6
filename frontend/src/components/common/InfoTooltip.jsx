import React from 'react'
import Tooltip from './Tooltip'
import styles from './InfoTooltip.module.css'

export default function InfoTooltip ({ text }) {
  return (
    <Tooltip content={text}>
      <span className={styles.wrap} tabIndex={0} role="button" aria-label={`More information: ${text}`}>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="10" cy="10" r="8" />
          <path d="M10 9v5" strokeLinecap="round" />
          <circle cx="10" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      </span>
    </Tooltip>
  )
}
