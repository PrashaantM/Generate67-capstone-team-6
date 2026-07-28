import React from 'react'
import DifficultyBadge from '../questions/DifficultyBadge'
import styles from './ExamAutoGenerationPanel.module.css'

export default function MandatoryQuestionsSelector({
  questions,
  selectedQuestionIds,
  onToggleQuestion,
}) {
  return (
    <section className={styles.section} aria-labelledby="mandatory-heading">
      <h3 id="mandatory-heading">Select Mandatory Questions</h3>

      {questions.length === 0 ? (
        <p className={styles.meta}>
          Link question banks to choose mandatory questions from eligible pool
          questions.
        </p>
      ) : (
        <div className={styles.questionList}>
          {questions.map((question) => (
            <label key={question.question_id} className={styles.questionRow}>
              <span>
                <strong>{question.question_text}</strong>
                <div className={styles.meta}>
                  {question.bank_name}
                  {question.difficulty ? (
                    <>
                      {' · '}
                      <DifficultyBadge difficulty={question.difficulty} />
                    </>
                  ) : ''}
                </div>
              </span>
              <input
                type="checkbox"
                checked={selectedQuestionIds.includes(question.question_id)}
                onChange={() => onToggleQuestion(question.question_id)}
                aria-label={`Mandatory: ${question.question_text}`}
              />
            </label>
          ))}
        </div>
      )}
    </section>
  )
}
