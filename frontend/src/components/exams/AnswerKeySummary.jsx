import React from 'react'

/**
 * What one question's answer key says, for either of the two answer key views.
 *
 * A hand-graded question maps no lettered option, so "Correct label: Missing"
 * describes it wrongly twice over: nothing is missing, and there is no label to
 * have. Its key is the set of accepted answers the grader marks against.
 *
 * Takes its class names from the caller because the two views style the same
 * markup from different CSS modules.
 */
export default function AnswerKeySummary ({ question, styles }) {
  if (question.graded_manually) {
    return (
      <>
        <div className={styles.summary}>
          <span className={styles.label}>Graded manually</span>
        </div>

        {question.accepted_answers?.length > 0
          ? (
            <div className={styles.acceptedStack}>
              <span className={styles.label}>Accepted answers</span>
              {question.accepted_answers.map(group => (
                <div key={group.blank_key ?? 'answer'} className={styles.acceptedRow}>
                  {group.blank_key && (
                    <span className={styles.acceptedBlank}>Blank ({group.blank_key})</span>
                  )}
                  <span>{group.answers.join(', ')}</span>
                </div>
              ))}
            </div>
            )
          : (
            <div className={styles.summary}>
              <span className={styles.missing}>Missing</span>
            </div>
            )}
      </>
    )
  }

  return (
    <>
      <div className={styles.summary}>
        <span className={styles.label}>Correct label:</span>
        {question.correct_labels?.length > 0
          ? <span className={styles.correctLabels}>{question.correct_labels.join(', ')}</span>
          : <span className={styles.missing}>Missing</span>}
      </div>

      {question.correct_options?.length > 0 && (
        <div className={styles.optionStack}>
          {question.correct_options.map(option => (
            <div key={option.option_label} className={styles.mappingRow}>
              <span className={styles.mapping}>
                <span className={styles.mappingLabel}>Selected label {option.option_label}</span>
                <span className={styles.mappingText}>Mapped option text: {option.option_text}</span>
              </span>
              <span className={styles.correctMark}>✓</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
