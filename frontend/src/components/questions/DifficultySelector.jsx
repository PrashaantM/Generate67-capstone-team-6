import React from 'react'
import styles from './DifficultySelector.module.css'

const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard']

const LEVEL_CLASS = {
  easy: styles.easy,
  medium: styles.medium,
  hard: styles.hard,
}

/**
 * Shared editable difficulty picker (Easy/Medium/Hard segmented buttons),
 * color-coded to match DifficultyBadge. Used by both the question editor
 * and the CSV import preview so there's one implementation instead of two.
 * The caller owns what a click means (e.g. toggle-off vs. always-select) —
 * this just renders the buttons and reports which one was clicked.
 */
export default function DifficultySelector ({ value, onChange, disabled = false, ariaLabel, compact = false }) {
  return (
    <div
      className={`${styles.group}${compact ? ` ${styles.compact}` : ''}`}
      role="group"
      aria-label={ariaLabel}
    >
      {DIFFICULTY_LEVELS.map((level) => (
        <button
          key={level}
          type="button"
          className={`${styles.button} ${LEVEL_CLASS[level]}${value === level ? ` ${styles.active}` : ''}`}
          aria-pressed={value === level}
          onClick={() => onChange(level)}
          disabled={disabled}
        >
          {level[0].toUpperCase() + level.slice(1)}
        </button>
      ))}
    </div>
  )
}
