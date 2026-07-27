import React from 'react'
import { getLabelChipColors } from '../../utils/labelColor'
import styles from './QuestionLabelBadge.module.css'

// Displays one reusable label consistently everywhere labels show up
// (question lists/cards/previews, exam question selection, question details).
// GitHub-style chip: every visual (text/background/border) is derived from
// the label's own single base color, not mapped onto a fixed palette of
// classes -- the color itself is the identifier, with no separate dot/icon.
export default function QuestionLabelBadge ({ label, onRemove }) {
  const colors = label.color ? getLabelChipColors(label.color) : null
  const style = colors
    ? {
        '--label-text': colors.text,
        '--label-bg': colors.background,
        '--label-border': colors.border,
      }
    : undefined

  return (
    <span className={styles.badge} style={style}>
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
