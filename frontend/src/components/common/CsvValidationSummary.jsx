import React from 'react'
import styles from './CsvValidationSummary.module.css'

const ICON = { ok: '✓', warn: '⚠', error: '✕' }

function statusOf (check) {
  if (check.status) return check.status
  return check.ok ? 'ok' : 'warn'
}

export default function CsvValidationSummary ({ checks }) {
  if (!checks || checks.length === 0) return null

  return (
    <ul className={styles.checklist}>
      {checks.map((check) => {
        const status = statusOf(check)
        return (
          <li key={check.message} className={styles[status] || styles.warn}>
            {ICON[status] || ICON.warn} {check.message}
          </li>
        )
      })}
    </ul>
  )
}
