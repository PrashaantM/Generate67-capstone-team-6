import React from 'react'
import styles from './QuestionImportResultPanel.module.css'

// Shared post-submit result panel for question-import flows: a dismissible
// success summary plus optional skipped/warnings/file_warnings breakdowns,
// used by both the "create a new bank" and "append to an existing bank"
// import flows so a (possibly partial) import result looks the same either
// way. `heading` is caller-supplied since the two flows report different
// things (created a bank vs. added to one).
export default function QuestionImportResultPanel ({
  heading,
  skipped = [],
  warnings = [],
  fileWarnings = [],
  positionIsLine = false,
  onDismiss,
}) {
  return (
    <div className={styles.resultBox} role="status">
      <div className={styles.resultHeader}>
        <p className={styles.successMessage}>{heading}</p>
        <button
          type="button"
          className={styles.removeButton}
          aria-label="Dismiss import result"
          onClick={onDismiss}
        >
          ×
        </button>
      </div>
      {skipped.length > 0 && (
        <div className={styles.errorBox} role="alert">
          <strong>{skipped.length} question(s) skipped:</strong>
          <ul className={styles.errorList}>
            {skipped.map((skip) => (
              <li key={`${skip.question_number}-${skip.message}`}>
                Question {skip.question_number}
                {positionIsLine ? ` (line ${skip.row})` : ''}: {skip.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className={styles.errorBox} role="status">
          <strong>{warnings.length} question(s) imported with a warning:</strong>
          <ul className={styles.errorList}>
            {warnings.map((warning) => (
              <li key={`${warning.question_number}-${warning.message}`}>
                Question {warning.question_number}
                {positionIsLine ? ` (line ${warning.row})` : ''}: {warning.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {fileWarnings.length > 0 && (
        <div className={styles.noteBox} role="status">
          <strong>Note:</strong>
          <ul className={styles.errorList}>
            {fileWarnings.map((warning) => (
              <li key={`${warning.row}-${warning.message}`}>{warning.message}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
