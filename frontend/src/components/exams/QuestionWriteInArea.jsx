import React from 'react'
import styles from './QuestionWriteInArea.module.css'

// Mirrors _write_in_area in the backend's routers/exports.py, which draws the
// same thing on the exported paper. A preview that disagrees with the paper is
// worse than no preview, so the two rules are kept identical: keyed off the
// absence of displayed choices, one ruled line per blank for fill in the blank,
// a few lines of open space for a short answer.
const SHORT_ANSWER_LINE_COUNT = 3

/**
 * The space a student writes in, for a question with no lettered choices.
 *
 * Renders nothing when the question has choices, so callers can drop it in
 * beside their existing option list without branching.
 */
export default function QuestionWriteInArea ({ questionType, blankKeys, hasOptions }) {
  if (hasOptions) return null

  const keys = blankKeys ?? []
  const isFillInTheBlank = questionType === 'cloze' && keys.length > 0

  // Fill in the blank puts its blanks on one row, so the sentence above and the
  // slots below it read in the same order at a glance. A short answer gets
  // stacked full-width lines instead, since there is one answer to write.
  if (isFillInTheBlank) {
    return (
      <div className={styles.writeInArea}>
        <div className={styles.writeInInlineRow}>
          <span className={styles.writeInHeading}>Answer:</span>
          {keys.map(key => (
            <span key={key} className={styles.writeInInlineSlot}>
              <span className={styles.writeInLabel}>({key})</span>
              <span className={styles.writeInInlineRule} />
            </span>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className={styles.writeInArea}>
      <span className={styles.writeInHeading}>Answer:</span>
      {Array.from({ length: SHORT_ANSWER_LINE_COUNT }, (_unused, index) => (
        <div key={index} className={styles.writeInLine}>
          <span className={styles.writeInRule} />
        </div>
      ))}
    </div>
  )
}
