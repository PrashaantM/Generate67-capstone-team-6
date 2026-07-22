import React from 'react'
import PopoverCard from '../common/PopoverCard'
import styles from '../../pages/ExamDetailPage.module.css'

export default function QuestionOptionsPopover ({ question, anchorEl, detail, onClose }) {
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
          {!detail ? (
            <p className={styles.muted}>Loading answer choices...</p>
          ) : (
            <ol className={styles.optionsPopoverList}>
              {detail.answer_options.map(option => (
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
