import React from 'react'
import styles from './QuestionLabelBadge.module.css'

// Displays one reusable label consistently everywhere labels show up
// (question lists/cards/previews, exam question selection, question details).
export default function QuestionLabelBadge ({ label, onRemove }) {
  const style = label.color ? { '--label-color': label.color } : undefined

  return (
    <span className={styles.badge} style={style}>
      {label.color && <span className={styles.dot} aria-hidden="true" />}
      {label.name}
      {onRemove && (
        <button
          type="button"
          className={styles.remove}
          aria-label={`Remove label ${label.name}`}
          onClick={onRemove}
        >
          ×
        </button>
      )}
    </span>
  )
}
