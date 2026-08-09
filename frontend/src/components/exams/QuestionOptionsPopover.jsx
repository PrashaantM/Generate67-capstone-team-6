import React from 'react'
import PopoverCard from '../common/PopoverCard'
import styles from '../../pages/ExamDetailPage.module.css'

export default function QuestionOptionsPopover ({ question, anchorEl, detail, failed, onClose }) {
  // The bank question detail carries hidden rows too -- a hand-graded
  // question's accepted answers live there. Those are not lettered choices and
  // must never be listed as though a student picked between them.
  const choices = (detail?.answer_options ?? []).filter(
    option => option.is_displayed !== false
  )

  return (
    <PopoverCard open={Boolean(question)} onClose={onClose} anchorEl={anchorEl}>
      {question && (
        <div className={styles.optionsPopover}>
          <div className={styles.optionsPopoverHeader}>
            <h3>{question.question_text}</h3>
            <button
              type="button"
              className={styles.optionsPopoverClose}
              aria-label="Close"
              onClick={onClose}
            >
              ×
            </button>
          </div>
          {/* A failed fetch has to say so: this used to sit on "Loading" with
              nothing on its way, which reads as a hang rather than an error. */}
          {failed && !detail ? (
            <p className={styles.muted}>Unable to load answer choices.</p>
          ) : !detail ? (
            <p className={styles.muted}>Loading answer choices...</p>
          ) : (
            <ol className={styles.optionsPopoverList}>
              {choices.map(option => (
                <li
                  key={option.answer_option_id}
                  className={option.is_correct ? styles.optionCorrect : undefined}
                >
                  <span className={styles.optionLabel}>{option.default_label}.</span> {option.option_text}
                  {option.is_correct && <span className={styles.optionCorrectTag}>Correct</span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </PopoverCard>
  )
}
