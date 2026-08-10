import React from 'react'
import styles from './DifficultyBadge.module.css'

const DIFFICULTY_CLASS = {
  easy: styles.easy,
  medium: styles.medium,
  hard: styles.hard,
}

/**
 * Shared color-coded difficulty indicator: green/orange/red for
 * easy/medium/hard. `children` controls the exact text shown (defaults to
 * the raw `difficulty` value) so every call site keeps whatever label
 * format it already displayed — only the color coding is new.
 */
export default function DifficultyBadge ({ difficulty, children }) {
  const key = String(difficulty || '').toLowerCase()
  const className = DIFFICULTY_CLASS[key] || styles.unknown

  return (
    <span className={`${styles.badge} ${className}`}>
      <span className={styles.dot} />
      {children ?? difficulty}
    </span>
  )
}
