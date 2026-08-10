import React from 'react'
import PopoverCard from '../common/PopoverCard'
import styles from '../../pages/ExamDetailPage.module.css'

export default function QuestionOptionsPopover ({ question, anchorEl, detail, failed, onClose }) {
  // The bank question detail carries both kinds of row: lettered choices a
  // student picks between, and the hidden accepted answers a hand-graded
  // question is marked against. They are listed differently, because showing
  // accepted answers as "A. Paris  Correct" reads as a multiple choice question
  // that happens to have every option correct.
  const options = detail?.answer_options ?? []
  const choices = options.filter(option => option.is_displayed !== false)
  const acceptedAnswers = options.filter(option => option.is_displayed === false)

  // Accepted answers grouped by which blank they belong to, in stored order.
  // A short answer question, and a fill in the blank written with a bare
  // "_____", have a single group whose blank_key is null.
  const acceptedByBlank = []
  acceptedAnswers.forEach(option => {
    const key = option.blank_key ?? null
    const group = acceptedByBlank.find(entry => entry.key === key)
    if (group) {
      group.answers.push(option.option_text)
      return
    }
    acceptedByBlank.push({ key, answers: [option.option_text] })
  })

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
          ) : choices.length > 0 ? (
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
          ) : acceptedByBlank.length > 0 ? (
            <div>
              <p className={styles.muted}>Accepted answers</p>
              <ul className={styles.optionsPopoverList}>
                {acceptedByBlank.map(group => (
                  <li key={group.key ?? 'answer'}>
                    {group.key && (
                      <span className={styles.optionLabel}>Blank ({group.key})</span>
                    )}{' '}
                    {group.answers.join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className={styles.muted}>No answer choices are stored for this question.</p>
          )}
        </div>
      )}
    </PopoverCard>
  )
}
